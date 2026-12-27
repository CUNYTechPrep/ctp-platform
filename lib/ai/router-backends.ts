// The accounts behind CTP's classroom router (docs/ai.md): their limits, what goes where, and
// which key has an account of its own. The router decides and enforces all of it. Here is only
// how staff read and change it. Server only. The routes check who's asking.

import { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { isOffCohort, isTeamOffCohort } from "../cohorts/partners";
import { readRuntimeEnv } from "../env";
import { recordBackendOf } from "./backend-keys";
import { endOwners } from "./owner-rows";
import { pickPlatformKey, platformKeyOf } from "./platform-key";
import { backendName, USE_ORDER, type Backend, type Backends, type Fit, type Use } from "./backends";
import { routerWith, type Router } from "./create-router-key";
import { ask, checkChange, makeChange, nextToKeys, type Change, type Refused, type SaveResult } from "./router-change";
import { routerIdSchema } from "./router-keys";

const KEEP_MS = 60_000;
export const accountIdSchema = z.string().regex(/^anthropic:[a-z0-9]{1,20}$/);
const backendIdSchema = z.union([accountIdSchema, z.enum(["workers-ai", "elevenlabs"])]);

const amount = z.number().nonnegative();
const use = z.enum(USE_ORDER as [Use, ...Use[]]);
const backendSchema = z.object({
  id: backendIdSchema,
  name: z.string().nullable(),
  unit: z.enum(["usd", "credits"]),
  ready: z.boolean(),
  uses: z.array(use),
  limit: amount.nullable(),
  owner_limit: amount.nullable(),
  holds: amount.nullable(),
  warn: amount,
  used: amount,
  runs_out: z.iso.datetime().nullable(),
  partner: z.boolean().optional(),
  keys: z.array(z.string()).optional(),
  failover: z.string().nullish(),
  failover_max: amount.nullish(),
  failover_ready: z.boolean().optional(),
  keys_total: amount.nullable(),
  with_failover: amount.nullable(),
  checked: z.boolean(),
  over: amount,
  near: z.boolean(),
  only_with_failover: z.boolean(),
  keys_without_monthly_limit: z.number().optional(),
});
const answerSchema = z.object({ backends: z.array(backendSchema), uses: z.record(use, z.string()) });

export function toBackends(answer: unknown): Extract<Backends, { state: "ok" }> {
  const { backends, uses } = answerSchema.parse(answer);
  return {
    state: "ok",
    uses,
    backends: backends.map(({ owner_limit: ownerLimit, runs_out: runsOut, keys_total: keysTotal, with_failover: withFailover, only_with_failover: onlyWithFailover, keys_without_monthly_limit: keysWithoutLimit = 0, partner = false, keys, failover = null, failover_max: failoverMax = null, failover_ready: failoverReady = false, ...rest }): Backend => ({
      ...rest,
      ownerLimit,
      runsOut,
      keysTotal,
      withFailover,
      onlyWithFailover,
      keysWithoutLimit,
      account: keys ? { partner, keys, failover, failoverMax, failoverReady } : null,
    })),
  };
}

export const backendsRouter = async () => routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_BACKENDS_TOKEN");

export async function readBackends(router: Router | null, fetcher: typeof fetch = fetch): Promise<Backends> {
  const address = nextToKeys(router, "backends");
  if (!router || !address) return { state: "off" };
  try {
    const response = await ask(router, address, 3_000, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: no backends, status ${response.status}`);
      // A router from before this doesn't have the address, or doesn't know the token.
      return { state: [401, 403, 404].includes(response.status) ? "off" : "unavailable" };
    }
    return toBackends(await response.json());
  } catch {
    console.error("classroom router: no backends, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}

let kept: { at: number; backends: Backends } | null = null;
/** After any change that all keys together count for. */
export function forgetBackends(): void {
  kept = null;
}
/** The same answer for a minute, so a slow router doesn't slow every page. */
export async function getBackends(): Promise<Backends> {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.backends;
  const backends = await readBackends(await backendsRouter());
  kept = { at: Date.now(), backends };
  return backends;
}

/** The router's other tokens don't see the names that staff gave, so they're filled in here. */
export function withNames<Result extends SaveResult | { over?: Fit[]; warnings?: Fit[] }>(result: Result, backends: Backends): Result {
  if (backends.state !== "ok") return result;
  const name = (fits: Fit[]) => fits.map((fit) => ({ ...fit, name: backendName(backends.backends.find(({ id }) => id === fit.backend) ?? { id: fit.backend }) }));
  return { ...result, ...("warnings" in result && result.warnings ? { warnings: name(result.warnings) } : {}), ...("over" in result && result.over ? { over: name(result.over) } : {}) };
}

const notEmpty = (set: object) => Object.values(set).some((value) => value !== undefined);
const money = amount.max(100_000_000).nullable();
/** What staff can change about one backend. The owner's limit isn't here: that's the owner's. */
const settingsSchema = z.strictObject({
  backend: backendIdSchema,
  set: z
    .strictObject({
      name: z.string().trim().min(1).max(40).regex(/^(?!sk-)/, "That looks like a key.").nullable(),
      limit: money,
      warn: z.number().min(1).max(100).nullable(),
      partner: z.boolean(),
      failover: accountIdSchema.nullable(),
      failoverMax: money,
    })
    .partial()
    .refine(notEmpty),
});
/** Which account is the one for each kind of use, and which key is the platform's own. */
const usesSchema = z.strictObject({ uses: z.partialRecord(use, accountIdSchema).optional(), platform: z.strictObject({ routerId: routerIdSchema, backend: accountIdSchema.nullable() }).optional() }).refine(notEmpty);
/** Null gives the key back to the usual accounts. */
const keySchema = z.strictObject({ routerId: routerIdSchema, backend: accountIdSchema.nullable() });
export const backendsSchema = z.union([settingsSchema, usesSchema, keySchema]);
export type BackendsChange = z.infer<typeof backendsSchema>;

/** The router's own words for a change, and what the audit log gets. */
async function toChange(db: Db, change: BackendsChange): Promise<Pick<Change, "body" | "actions"> & { target: { targetType: string; targetId: string }; metadata: Prisma.InputJsonObject; keys: Record<string, string | null> }> {
  if ("set" in change) {
    const { failoverMax, ...set } = change.set;
    // Without an owner nobody could take their limit away anymore.
    const body = { ...set, ...(failoverMax === undefined ? {} : { failover_max: failoverMax }), ...(set.partner === false ? { owner_limit: null } : {}) };
    return { body: { backends: { [change.backend]: body } }, actions: { asked: "router_backend.change_asked", changed: "router_backend.changed", refused: "router_backend.change_refused" }, target: { targetType: "router_backend", targetId: change.backend }, metadata: { set: change.set }, keys: {} };
  }
  if ("routerId" in change) {
    const keys = { [change.routerId]: change.backend };
    return { body: { keys }, actions: { asked: "router_backend.key_change_asked", changed: "router_backend.key_changed", refused: "router_backend.key_change_refused" }, target: { targetType: "router_key", targetId: change.routerId }, metadata: { routerId: change.routerId, backend: change.backend }, keys };
  }
  const { uses, platform } = change;
  const before = platform ? await platformKeyOf(db) : null;
  // The key that was the platform's goes back to the usual account.
  const keys = platform ? { ...(before && before !== platform.routerId ? { [before]: null } : {}), [platform.routerId]: platform.backend } : {};
  return {
    body: { ...(uses ? { uses } : {}), ...(Object.keys(keys).length > 0 ? { keys } : {}) },
    actions: { asked: "router_backend.uses_change_asked", changed: "router_backend.uses_changed", refused: "router_backend.uses_change_refused" },
    target: { targetType: "router_backends", targetId: "all" },
    metadata: { ...(uses ? { uses } : {}), ...(platform ? { platform } : {}) },
    keys,
  };
}

/** The accounts that a partner pays for and that the platform's own key would use: with its own account, as one for everyone, or when one of those is full. */
function partnersFor(backends: Backend[], uses: Record<Use, string>, own: string | null): string[] {
  const reached = new Set<string>();
  const next = [...Object.values(uses), ...(own ? [own] : [])];
  for (let id = next.pop(); id !== undefined; id = next.pop()) {
    if (reached.has(id)) continue;
    reached.add(id);
    const failover = backends.find((backend) => backend.id === id)?.account?.failover;
    if (failover) next.push(failover);
  }
  return backends.filter(({ id, account }) => account?.partner && reached.has(id)).map(({ id }) => id);
}

/** What the platform does is never paid by a partner. Null when the change keeps it that way. */
async function problemWith(db: Db, now: Extract<Backends, { state: "ok" }>, change: BackendsChange): Promise<Refused | null> {
  const key = await platformKeyOf(db);
  const accountOf = (id: string | null) => (id && now.backends.find(({ account }) => account?.keys.includes(id))?.id) || null;
  const before = partnersFor(now.backends, now.uses, accountOf(key));
  const backends = "set" in change ? now.backends.map((backend) => (backend.id === change.backend && backend.account ? { ...backend, account: { ...backend.account, partner: change.set.partner ?? backend.account.partner, failover: change.set.failover === undefined ? backend.account.failover : change.set.failover } } : backend)) : now.backends;
  const uses = "uses" in change ? { ...now.uses, ...change.uses } : now.uses;
  const platform = "platform" in change ? change.platform : undefined;
  const own = platform ? platform.backend : "routerId" in change && change.routerId === key ? change.backend : accountOf(key);
  if (partnersFor(backends, uses, own).some((id) => !before.includes(id))) return { ok: false, status: 409, message: "An EPL partner pays for that backend, so it's only for keys that staff give it. The platform's own key can't use it, and neither can everyone. Nothing changed." };
  if (platform && (await db.routerKey.findUnique({ where: { routerId: platform.routerId }, select: { id: true } }))) return { ok: false, status: 409, message: "That key belongs to a person or a team. Pick one that nobody has. Nothing changed." };
  if ("routerId" in change && change.backend !== null && now.backends.find(({ id }) => id === change.backend)?.account?.partner) {
    const holder = await db.routerKey.findUnique({ where: { routerId: change.routerId }, select: { userId: true, teamId: true } });
    if (holder?.teamId && (await isTeamOffCohort(db, change.backend, holder.teamId))) return { ok: false, status: 409, message: "This team isn't in a cohort of the EPL partner who pays for that backend. Say on the Cohorts page which cohorts the partner works with. Nothing changed." };
    if (holder?.userId && (await isOffCohort(db, change.backend, holder.userId))) return { ok: false, status: 409, message: "This fellow isn't in a cohort of the EPL partner who pays for that backend. Say on the Cohorts page which cohorts the partner works with. Nothing changed." };
  }
  return null;
}

export const NOT_SET_UP = { ok: false, status: 503, message: "Changing the backends isn't set up yet." } as const;

export async function changeBackends(db: Db, router: Router | null, { actorId, check = false, change }: { actorId: string; check?: boolean; change: BackendsChange }, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const address = nextToKeys(router, "backends");
  if (!router || !address) return NOT_SET_UP;
  const { body, actions, target, metadata, keys } = await toChange(db, change);
  // A name, a limit or a warning moves nothing to another account.
  const moves = !("set" in change) || change.set.partner !== undefined || change.set.failover !== undefined;
  const now = moves ? await readBackends(router, fetcher) : null;
  if (now) {
    if (now.state !== "ok") return { ok: false, status: 503, message: "The classroom router didn't say how the backends are now, so nothing changed. Try again in a moment." };
    const problem = await problemWith(db, now, change);
    if (problem) return problem;
  }
  const request = { address, body, problems: { 400: "The classroom router didn't take this. A backend that a partner pays for can't be the one for everyone, a failover, or have one. Nothing changed.", 404: "The classroom router doesn't have that key." } };
  if (check) return checkChange(router, request, fetcher);
  if ("set" in change && change.set.partner && now?.state === "ok" && !now.backends.find(({ id }) => id === change.backend)?.account?.partner) {
    // It starts without owners, also when the end of the last time couldn't be saved.
    await db.$transaction((tx) => endOwners(tx, actorId, { backend: change.backend }));
  }
  const result = await makeChange(db, router, { ...request, actions, audit: { actorId, ...target, metadata }, check: toBackends }, fetcher);
  if (!result.ok) return result;
  try {
    if ("set" in change && change.set.partner === false) await db.$transaction((tx) => endOwners(tx, actorId, { backend: change.backend }));
    if ("platform" in change && change.platform) await pickPlatformKey(db, change.platform.routerId);
    for (const [routerId, backend] of Object.entries(keys)) await recordBackendOf(db, routerId, backend);
  } catch {
    console.error("router backends: the router changed, but our own record of it didn't");
    return { ok: false, status: 503, message: "The classroom router did it, but we couldn't save our own note of it. Reload the page and save it again." };
  }
  return result;
}
