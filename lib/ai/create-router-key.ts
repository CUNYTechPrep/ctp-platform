// Makes a key for a person or a team in CTP's classroom router (docs/ai.md).
// Server only. The key goes to the staff member who asked and nowhere else: it's
// never saved, logged or put in an error. The route checks that it's staff.

import { z } from "zod";

import type { Db } from "../auth/store";
import { stringVar, type RuntimeEnv } from "../env";
import { stopsAfter } from "./key-dates";
import { setKeyState } from "./stop-router-key";
import { checkChange, tooMuch, type Refused, type SaveResult } from "./router-change";
import { KEY_KINDS, linkKey, NO_TEAM, ONLY_MODELS, refusalFor, routerIdSchema, teamKeySchema, type KeyKind } from "./router-keys";
import { writeAudit } from "../admin/write-audit";

const TIMEOUT_MS = 10_000;

export const newKeyKindSchema = z.object({ kind: z.enum(KEY_KINDS) });
/** For a person or a team, and never both. */
export const createKeySchema = newKeyKindSchema.extend({ userId: z.string().min(1).max(64).nullable(), team: teamKeySchema.optional(), /** Null for a key without an end. */ lastDay: z.string().max(20).nullable() }).refine(({ userId, team }) => (userId === null) !== (team === undefined));

const answerSchema = z.object({ id: routerIdSchema, key: z.string().regex(/^sk-[\w-]{8,200}$/), scopes: z.array(z.string()), expires: z.iso.datetime().optional() });

export type Router = { url: string; token: string };

/** The router with one of its tokens, each of which can do one thing. Null when it isn't set up. The address is the one that has the numbers too. */
export function routerWith(env: RuntimeEnv, tokenName: "CLASSROOM_ROUTER_CREATE_TOKEN" | "CLASSROOM_ROUTER_PAUSE_TOKEN" | "CLASSROOM_ROUTER_LIMITS_TOKEN" | "CLASSROOM_ROUTER_BACKENDS_TOKEN" | "CLASSROOM_ROUTER_USAGE_TOKEN"): Router | null {
  const [url, token] = ["CLASSROOM_ROUTER_USAGE_URL", tokenName].map((name) => stringVar(env, name));
  if (!url || !token || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)) return null;
  return { url, token };
}

export const keyMaker = (env: RuntimeEnv) => routerWith(env, "CLASSROOM_ROUTER_CREATE_TOKEN");

type Made = { made: "yes"; id: string; key: string; expires: string | null } | { made: "no"; over: Refused | null; /** It made as many as it may for now. */ enough: boolean } | { made: "unknown" };

/** What a key can do. Without scopes the router gives every model but code. */
const scopesOf = (kind: KeyKind) => (kind === "CODE" ? { scopes: ["code"] } : {});

/** Whether one more key of this kind fits in what there is. Only for a router that knows `check`: an older one would make the key. */
export const checkNewKey = (router: Router, kind: KeyKind, fetcher: typeof fetch = fetch): Promise<SaveResult> =>
  checkChange(router, { address: router.url.replace(/\/+$/, ""), body: { name: "check", ...scopesOf(kind) }, problems: { 400: "The classroom router didn't take this." } }, fetcher, "POST");

/** "no" only when the router said so. Without a clear answer there may be a key. */
async function makeKey({ url, token }: Router, name: string, kind: KeyKind, expires: Date | null, fetcher: typeof fetch): Promise<Made> {
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
      // Without scopes the router gives every model but code. Null is a key without a last day: with nothing
      // there, the router picks a last day itself.
      body: JSON.stringify({ name, ...scopesOf(kind), expires: expires?.toISOString() ?? null }),
      // A redirect could take the token to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const over = response.status === 409 ? await tooMuch(response) : null;
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: no new key, status ${response.status}`);
      return response.status >= 500 ? { made: "unknown" } : { made: "no", over, enough: response.status === 429 };
    }
    const { id, key, scopes, expires: end = null } = answerSchema.parse(await response.json());
    if (kind === "CODE" ? scopes.join() !== "code" : scopes.length === 0 || scopes.includes("code")) throw new Error("other scopes");
    return { made: "yes", id, key, expires: end };
  } catch {
    // Says nothing about the error, because a schema error can have parts of the answer in it.
    console.error("classroom router: no clear answer about a new key");
    return { made: "unknown" };
  }
}

export type CreateResult = { ok: true; key: string; linked: boolean; /** False when the key exists, but only the request for it is in the audit log. */ recorded: boolean; /** From the router, so it's only here when the key really stops. */ expires: string | null } | Refused;

export async function createRouterKey(db: Db, router: Router | null, { actorId, userId, team: asked, kind, lastDay }: { actorId: string; kind: KeyKind; lastDay: string | null } & ({ userId: string; team?: undefined } | { userId: null; team: z.infer<typeof teamKeySchema> }), fetcher: typeof fetch = fetch, stopper: Router | null = null): Promise<CreateResult> {
  if (!router) return { ok: false, status: 503, message: "Creating keys isn't set up yet." };
  const expires = lastDay === null ? null : stopsAfter(lastDay, new Date());
  if (lastDay !== null && !expires) return { ok: false, status: 422, message: "Pick a last day from today on, and not more than five years away." };
  const team = asked && (await db.team.findUnique({ where: { id: asked.id }, select: { id: true, name: true } }));
  if (asked && !team) return NO_TEAM;
  if (team && kind !== "MODELS") return ONLY_MODELS;
  const refusal = userId === null ? null : await refusalFor(db, userId);
  if (refusal) return refusal;

  // The router puts key names in its logs, so there's no name of a person or a team in it. It's in our record too, so a
  // key without a clear answer can be found in the router.
  const name = `${kind.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`;
  const write = (action: string, more: { asked?: string; routerId?: string; expires?: string | null } = {}) => writeAudit(db, { actorId, action, ...(team && asked ? { targetType: "team", targetId: team.id } : { targetType: "user", targetId: userId! }), metadata: { kind, name, lastDay, ...(team && asked ? { team: team.name, environment: asked.environment } : {}), ...more } });
  // Written down before the router is asked, so there's no key without a record of who asked for it.
  let entry: string;
  try {
    entry = (await write("router_key.create_asked")).id;
  } catch {
    console.error("router keys: no key was made, because it couldn't be written down");
    return { ok: false, status: 503, message: "We couldn't write this down, so no key was made. Try again in a moment." };
  }
  const record = async (action: string, more: { routerId?: string; expires?: string | null } = {}) => {
    try {
      await write(action, { asked: entry, ...more });
      return true;
    } catch {
      console.error(`router keys: ${action} couldn't be written down, for audit entry ${entry}`);
      return false;
    }
  };

  const made = await makeKey(router, name, kind, expires, fetcher);
  if (made.made === "no") {
    await record("router_key.create_refused");
    if (made.over) return { ...made.over, message: "All keys together could spend more than there is, so no key was made." };
    return { ok: false, status: 502, message: made.enough ? "The classroom router made as many keys as it may for now, so there's no new one. Turn off keys that nobody uses, or try again tomorrow." : "The classroom router refused to make a key. Check its settings." };
  }
  if (made.made === "unknown") return { ok: false, status: 502, message: "We couldn't tell if the key was made. Look for a new one in the table in a minute, before you try again." };

  // From here on there is a key, and nobody can see it a second time. So whatever goes wrong, they get it.
  const recorded = await record("router_key.created", { routerId: made.id, expires: made.expires });
  let linked = false;
  try {
    linked = (await linkKey(db, { actorId, routerId: made.id, kind, userId, team: asked })).ok;
    // Staff closed the account while the router made the key. Nobody should have this one.
    if (!linked && userId !== null && stopper && (await db.user.findUnique({ where: { id: userId }, select: { status: true } }))?.status === "CLOSED" && (await setKeyState(db, stopper, { actorId, routerId: made.id, state: "off" }, fetcher)).ok) {
      return { ok: false, status: 409, message: "Their account was removed just now, so the new key was turned off again." };
    }
  } catch {
    console.error("router keys: a new key isn't linked to its owner");
  }
  return { ok: true, key: made.key, linked, recorded, expires: made.expires };
}
