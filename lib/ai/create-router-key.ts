// Makes a key for a person or a team in CTP's classroom router (docs/ai.md).
// Server only. The key goes to the staff member who asked and nowhere else: it's
// never saved, logged or put in an error. The route checks that it's staff.

import { z } from "zod";

import type { Db, Tx } from "../auth/store";
import { stringVar, type RuntimeEnv } from "../env";
import { stopsAfter } from "./key-dates";
import { setKeyState } from "./stop-router-key";
import { checkChange, tooMuch, type Refused, type SaveResult } from "./router-change";
import { recordBackendOf, withoutBrought } from "./backend-keys";
import { getBackends } from "./router-backends";
import type { CodeUse } from "./code-use";
import { modelsRefusal } from "./model-grants";
import { isMix, keyModelsSchema, kindOf, type ModelName } from "./models";
import { linkKey, NO_PROJECT, NO_TEAM, ONLY_MODELS, refusalFor, routerIdSchema, teamKeySchema, type Refusal } from "./router-keys";
import { writeAudit } from "../admin/write-audit";
import { logError, rowId } from "../observability/log";

const TIMEOUT_MS = 10_000;

/** What the key is for. */
export const newKeyModelsSchema = z.object({ models: keyModelsSchema });
/** For a person or a team, and never both. */
export const createKeySchema = newKeyModelsSchema.extend({ userId: z.string().min(1).max(64).nullable(), team: teamKeySchema.optional(), /** Null for a key without an end. */ lastDay: z.string().max(20).nullable() }).refine(({ userId, team }) => (userId === null) !== (team === undefined));

const answerSchema = z.object({ id: routerIdSchema, key: z.string().regex(/^sk-[\w-]{8,200}$/), scopes: z.array(z.string()), expires: z.iso.datetime().optional(), shares: routerIdSchema.optional() });

export type Router = { url: string; token: string };

/** The router with one of its tokens, each of which can do one thing. Null when it isn't set up. The address is the one that has the numbers too. */
export function routerWith(env: RuntimeEnv, tokenName: "CLASSROOM_ROUTER_CREATE_TOKEN" | "CLASSROOM_ROUTER_PAUSE_TOKEN" | "CLASSROOM_ROUTER_LIMITS_TOKEN" | "CLASSROOM_ROUTER_BACKENDS_TOKEN" | "CLASSROOM_ROUTER_VOICES_TOKEN" | "CLASSROOM_ROUTER_USAGE_TOKEN" | "CLASSROOM_ROUTER_SCOPES_TOKEN" | "CLASSROOM_ROUTER_BROUGHT_TOKEN"): Router | null {
  const [url, token] = ["CLASSROOM_ROUTER_USAGE_URL", tokenName].map((name) => stringVar(env, name));
  if (!url || !token || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)) return null;
  return { url, token };
}

export const keyMaker = (env: RuntimeEnv) => routerWith(env, "CLASSROOM_ROUTER_CREATE_TOKEN");

type Made = { made: "yes"; id: string; key: string; expires: string | null; /** It spends the limits of their other keys. */ shared: boolean } | { made: "no"; over: Refused | null; /** It made as many as it may for now. */ enough: boolean } | { made: "unknown" };

/** Whether one more key like this fits in what there is. Only for a router that knows `check`: an older one would make the key. */
export const checkNewKey = (router: Router, models: readonly ModelName[], fetcher: typeof fetch = fetch): Promise<SaveResult> =>
  checkChange(router, { address: router.url.replace(/\/+$/, ""), body: { name: "check", scopes: [...models] }, problems: { 400: "The classroom router didn't take this." } }, fetcher, "POST");

/** "no" only when the router said so. Without a clear answer there may be a key. */
async function makeKey({ url, token }: Router, { name, models, expires, sharesWith }: { name: string; models: readonly string[]; expires: Date | null; sharesWith: string | null }, fetcher: typeof fetch): Promise<Made> {
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
      // Null is a key without a last day: with nothing there, the router picks a last day itself.
      body: JSON.stringify({ name, scopes: models, expires: expires?.toISOString() ?? null, ...(sharesWith ? { shares_with: sharesWith } : {}) }),
      // A redirect could take the token to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const over = response.status === 409 ? await tooMuch(response) : null;
      await response.body?.cancel().catch(() => {});
      logError("router.new_key.refused", { status: response.status });
      return response.status >= 500 ? { made: "unknown" } : { made: "no", over, enough: response.status === 429 };
    }
    const { id, key, scopes, shares, expires: end = null } = answerSchema.parse(await response.json());
    if ([...scopes].sort().join() !== [...models].sort().join()) throw new Error("other scopes");
    return { made: "yes", id, key, expires: end, shared: shares !== undefined };
  } catch {
    // Says nothing about the error, because a schema error can have parts of the answer in it.
    logError("router.new_key.no_answer");
    return { made: "unknown" };
  }
}

export type CreateResult = { ok: true; key: string; linked: boolean; /** False when the key exists, but only the request for it is in the audit log. */ recorded: boolean; /** From the router, so it's only here when the key really stops. */ expires: string | null } | Refused;

/** One person or one team. */
export type KeyOwner = { userId: string } | { teamId: string };

/** A key that someone makes for themselves or their team (lib/ai/own-keys.ts). */
export type OwnKeyRules = {
  /** What they call it. */
  name: string;
  /** Whether they still may, when the key is there. */
  last: (tx: Tx) => Promise<Refusal | null>;
  /** The account it's for, when it never uses another one. It's written down in the same step as whose key it is. */
  backend?: string;
  /** What the key needs before they get it, by the router's id. When that doesn't work, the key is turned off again. */
  finish?: (routerId: string) => Promise<Refused | null>;
};

/**
 * The key whose limits a new one shares: the first one that this person or team got. Null when they have none, or the
 * router is too old for it. "unknown" when it didn't answer, because a key with limits of its own would be one too many.
 */
export async function sharesWithFor(db: Db, owner: KeyOwner, use: CodeUse): Promise<string | null | "unknown"> {
  // One for a partner's backend can't share with the others.
  const keys = await withoutBrought(db, await db.routerKey.findMany({ where: owner, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { routerId: true } }));
  if (keys.length === 0 || use.state === "off") return null;
  if (use.state !== "ok") return "unknown";
  if (!use.sharing) return null;
  const there = new Set([...use.keys, ...use.models].map(({ id }) => id));
  return (keys.find(({ routerId }) => there.has(routerId)) ?? keys[0]!).routerId;
}

/** Longer than the router and we take to make a key. Without an answer by then there's none to wait for. */
const STILL_MAKING = 60_000;
export const ofOwner = (owner: KeyOwner) => ("teamId" in owner ? { targetType: "team", targetId: owner.teamId } : { targetType: "user", targetId: owner.userId });

/** What came of each of these requests for a key. Undefined for one without an answer. */
export async function answersTo(tx: Tx, asks: readonly { id: string }[]): Promise<(id: string) => { action: string; routerId?: string } | undefined> {
  const answers = asks.length === 0 ? [] : await tx.auditLog.findMany({ where: { action: { in: ["router_key.created", "router_key.create_refused"] }, OR: asks.map(({ id }) => ({ metadata: { path: ["asked"], equals: id } })) }, select: { action: true, metadata: true } });
  const read = answers.map(({ action, metadata }) => ({ action, ...(metadata as { asked?: string; routerId?: string }) }));
  return (id) => read.find(({ asked }) => asked === id);
}

/**
 * Why this owner can't get a key at this moment, or null. Only while nobody else can get one, so two requests at once
 * wait for each other here. A second key has to know the first one, or it gets limits of its own.
 */
export async function notNow(tx: Tx, owner: KeyOwner, seen: readonly string[], now: Date): Promise<Refusal | null> {
  const rows = await tx.routerKey.findMany({ where: owner, select: { routerId: true } });
  if (rows.length !== seen.length || rows.some(({ routerId }) => !seen.includes(routerId))) return { ok: false, status: 409, message: "Somebody changed these keys just now. Reload the page and look again." };
  const asks = await tx.auditLog.findMany({ where: { action: "router_key.create_asked", ...ofOwner(owner), createdAt: { gt: new Date(now.getTime() - STILL_MAKING) } }, select: { id: true } });
  const answerTo = await answersTo(tx, asks);
  const making = asks.map(({ id }) => answerTo(id)).some((answer) => !(answer && (answer.action === "router_key.create_refused" || rows.some(({ routerId }) => routerId === answer.routerId))));
  return making ? { ok: false, status: 409, message: "Another key is being made right now. Try again in a minute." } : null;
}

export const SHARING_UNKNOWN = { ok: false, status: 503, message: "The classroom router didn't say which keys they have, so no key was made. Try again in a minute." } as const;

export async function createRouterKey(db: Db, router: Router | null, { actorId, userId, team: asked, models, mixes = false, lastDay, sharesWith = null, first: before, own }: { actorId: string; /** The ones of a partner's backend have names of their own (brought.ts). */ models: readonly string[]; /** From canMix(). */ mixes?: boolean; lastDay: string | null; /** From sharesWithFor(). */ sharesWith?: string | null; /** Whether there can be one more. It's asked right before the request is written down, while nobody else can get a key. */ first?: (tx: Tx) => Promise<Refusal | null>; own?: OwnKeyRules } & ForWho, fetcher: typeof fetch = fetch, stopper: Router | null = null): Promise<CreateResult> {
  if (!router) return { ok: false, status: 503, message: "Creating keys isn't set up yet." };
  const expires = lastDay === null ? null : stopsAfter(lastDay, new Date());
  if (lastDay !== null && !expires) return { ok: false, status: 422, message: "Pick a last day from today on, and not more than five years away." };
  const team = asked && (await db.team.findUnique({ where: { id: asked.id }, select: { id: true, name: true, noProject: true } }));
  if (asked && !team) return NO_TEAM;
  if (team?.noProject) return NO_PROJECT;
  const kind = kindOf(models);
  if (team && kind !== "MODELS") return ONLY_MODELS;
  if (isMix(models) && !mixes) return NO_MIX;
  const refusal = userId === null ? null : await refusalFor(db, userId);
  if (refusal) return refusal;

  // The router puts key names in its logs, so there's no name of a person or a team in it. It's in our record too, so a
  // key without a clear answer can be found in the router.
  const name = `${kind.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`;
  const write = (action: string, more: { asked?: string; routerId?: string; expires?: string | null; limits?: "shared" | "own" } = {}, tx: Db | Tx = db) => writeAudit(tx, { actorId, action, ...(team && asked ? { targetType: "team", targetId: team.id } : { targetType: "user", targetId: userId! }), metadata: { kind, models: [...models], name, lastDay, limits: sharesWith ? "shared" : "own", ...(team && asked ? { team: team.name, environment: asked.environment } : {}), ...(own ? { own: true, label: own.name } : {}), ...more } });
  // Written down before the router is asked, so there's no key without a record of who asked for it.
  let entry: string;
  try {
    const first = await (before
      ? db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
          return (await before(tx)) ?? (await write("router_key.create_asked", {}, tx)).id;
        })
      : write("router_key.create_asked").then(({ id }) => id));
    if (typeof first !== "string") return first;
    entry = first;
  } catch {
    logError("router.new_key.not_audited");
    return { ok: false, status: 503, message: "We couldn't write this down, so no key was made. Try again in a moment." };
  }
  const record = async (action: string, more: { routerId?: string; expires?: string | null; limits?: "shared" | "own" } = {}) => {
    try {
      await write(action, { asked: entry, ...more });
      return true;
    } catch {
      logError("router.new_key.not_finished", { auditEntry: rowId(entry) });
      return false;
    }
  };

  const made = await makeKey(router, { name, models, expires, sharesWith }, fetcher);
  if (made.made === "no") {
    await record("router_key.create_refused");
    if (made.over) return { ...made.over, message: "All keys together could spend more than there is, so no key was made." };
    return { ok: false, status: 502, message: made.enough ? "The classroom router made as many keys as it may for now, so there's no new one. Turn off keys that nobody uses, or try again tomorrow." : "The classroom router refused to make a key. Check its settings." };
  }
  if (made.made === "unknown") return { ok: false, status: 502, message: "We couldn't tell if the key was made. Look for a new one in the table in a minute, before you try again." };

  // From here on there is a key, and nobody can see it a second time. So whatever goes wrong, they get it.
  const recorded = await record("router_key.created", { routerId: made.id, expires: made.expires, limits: made.shared ? "shared" : "own" });
  let linked = false;
  // Without the limits of their other keys it would double what they can use.
  const wrong = sharesWith !== null && !made.shared;
  try {
    linked = !wrong && (await linkKey(db, { actorId, routerId: made.id, kind, userId, team: asked, ...(own ? { own: { name: own.name, refusal: own.last, backend: own.backend } } : {}) })).ok;
    // Staff closed the account while the router made the key. Nobody should have this one.
    if (!linked && userId !== null && stopper && (await db.user.findUnique({ where: { id: userId }, select: { status: true } }))?.status === "CLOSED" && (await setKeyState(db, stopper, { actorId, routerId: made.id, state: "off" }, fetcher)).ok) {
      return { ok: false, status: 409, message: "Their account was removed just now, so the new key was turned off again." };
    }
  } catch {
    logError("router.new_key.no_owner");
  }
  // Nobody saw this one yet, so it can go again. A key that isn't in their list is one they couldn't turn off.
  if (wrong || (own && !linked)) {
    const off = (await setKeyState(db, stopper, { actorId, routerId: made.id, state: "off" }, fetcher).catch(() => null))?.ok === true;
    if (!off) logError("router.new_key.not_turned_off");
    if (own) return { ok: false, status: 409, message: `Something changed while the key was made, so you didn't get one. ${off ? "Reload the page and try again." : "We couldn't turn it off either, so tell staff before you try again."}` };
    return { ok: false, status: 502, message: `The classroom router made a key with limits of its own, so nobody got it. ${off ? "We turned it off again. Check the router's settings." : `We couldn't turn it off. It's called ${name}: look for it in the table in a minute, and turn it off there.`}` };
  }
  const NO_LIMITS: Refused = { ok: false, status: 503, message: "We couldn't set the limits of this key, so you didn't get one." };
  // That took a moment. Whoever gets the key still has to be its owner, and to be allowed the limits it has now.
  const stillTheirs = async (rules: OwnKeyRules): Promise<Refused | null> =>
    (await db.routerKey.findFirst({ where: { routerId: made.id, userId, teamId: team?.id ?? null }, select: { id: true } })) ? db.$transaction(rules.last) : { ok: false, status: 409, message: "Something changed while the key was made, so you didn't get one. Reload the page and try again." };
  const unfinished = own?.finish ? await own.finish(made.id).then((not) => not ?? stillTheirs(own)).catch(() => NO_LIMITS) : null;
  if (unfinished) {
    const off = (await setKeyState(db, stopper, { actorId, routerId: made.id, state: "off" }, fetcher).catch(() => null))?.ok === true;
    if (!off) logError("router.new_key.no_limits");
    return { ...unfinished, message: off ? unfinished.message : `${unfinished.message} We couldn't turn it off either. Turn it off in your list, or tell staff when it isn't there.` };
  }
  if (sharesWith && linked) await sameBackend(db, made.id, sharesWith);
  return { ok: true, key: made.key, linked, recorded, expires: made.expires };
}

export const NO_MIX = { ok: false, status: 409, message: "The classroom router can't make one key for Claude Code and other models yet. Make two." } as const;

type ForWho = { userId: string; team?: undefined } | { userId: null; team: z.infer<typeof teamKeySchema> };

/** Makes a key that staff asked for. It spends the same limits as the ones this person or team has. */
export async function createStaffKey(db: Db, { maker, stopper, readUse, readMix = async () => false }: { maker: Router | null; stopper: Router | null; readUse: () => Promise<CodeUse>; /** From canMix(). */ readMix?: () => Promise<boolean> }, asked: { actorId: string; models: readonly ModelName[]; lastDay: string | null } & ForWho, fetcher: typeof fetch = fetch): Promise<CreateResult> {
  const owner: KeyOwner = asked.userId === null ? { teamId: asked.team.id } : { userId: asked.userId };
  const [rows, use] = await Promise.all([db.routerKey.findMany({ where: owner, select: { routerId: true } }), readUse()]);
  const sharesWith = await sharesWithFor(db, owner, use);
  if (sharesWith === "unknown") return SHARING_UNKNOWN;
  const seen = rows.map(({ routerId }) => routerId);
  return createRouterKey(db, maker, { ...asked, mixes: isMix(asked.models) && (await readMix()), sharesWith, first: async (tx) => (await notNow(tx, owner, seen, new Date())) ?? modelsRefusal(tx, owner, asked.models) }, fetcher, stopper);
}

/** A key that shares its limits also uses the backend they're spent on, so our record has it from today on. */
async function sameBackend(db: Db, routerId: string, sharesWith: string): Promise<void> {
  try {
    const known = await db.backendKey.findFirst({ where: { routerId: sharesWith, removedAt: null }, select: { backend: true } });
    // A key that's off has no open record, and its limits can still be spent on that backend.
    const now = known ? null : await getBackends();
    const backend = known?.backend ?? (now?.state === "ok" ? now.backends.find(({ account }) => account?.keys.includes(sharesWith))?.id : null);
    if (backend) await recordBackendOf(db, routerId, backend);
  } catch {
    logError("router.key_backend.not_saved");
  }
}
