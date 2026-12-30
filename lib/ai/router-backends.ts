// The accounts behind CTP's classroom router (docs/ai.md): their limits, what goes where, and
// which key has an account of its own. The router decides and enforces all of it. Here is only
// how staff read and change it. Server only. The routes check who's asking.

import { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import { routerKeyRefusal } from "../admin/scope";
import type { Db } from "../auth/store";
import { isOffCohort, isTeamOffCohort } from "../cohorts/partners";
import { readRuntimeEnv } from "../env";
import { can, type Who } from "../permissions";
import { isBrought, recordBackendOf, withoutBrought } from "./backend-keys";
import { readOwners } from "./owner-rows";
import { pickPlatformKey, platformKeyOf } from "./platform-key";
import { backendName, mayAddKeys, mayChangeBackend, ownerOf, USE_ORDER, type Backend, type BackendActor, type Backends, type Fit, type OwnerRow, type Use } from "./backends";
import { routerWith, type Router } from "./create-router-key";
import { ask, checkChange, makeChange, nextToKeys, type Change, type Refused, type SaveResult } from "./router-change";
import { routerIdSchema } from "./router-keys";
import { auditNoteSchema } from "../admin/audit-note";
import { logError } from "../observability/log";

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
  // Only a router that lets one that isn't CTP's go on with CTP's has these two.
  failover_allowed: z.boolean().optional(),
  failover_used: amount.optional(),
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
    backends: backends.map(({ owner_limit: ownerLimit, runs_out: runsOut, keys_total: keysTotal, with_failover: withFailover, only_with_failover: onlyWithFailover, keys_without_monthly_limit: keysWithoutLimit = 0, partner = false, keys, failover = null, failover_max: failoverMax = null, failover_ready: failoverReady = false, failover_allowed: failoverAllowed = null, failover_used: failoverUsed = null, ...rest }): Backend => ({
      ...rest,
      ownerLimit,
      runsOut,
      keysTotal,
      withFailover,
      onlyWithFailover,
      keysWithoutLimit,
      account: keys ? { partner, keys, failover, failoverMax, failoverReady, failoverAllowed, failoverUsed } : null,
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
      logError("router.backends.refused", { status: response.status });
      // A router from before this doesn't have the address, or doesn't know the token.
      return { state: [401, 403, 404].includes(response.status) ? "off" : "unavailable" };
    }
    return toBackends(await response.json());
  } catch {
    logError("router.backends.no_answer");
    return { state: "unavailable" };
  }
}

let kept: { at: number; from: string | undefined; backends: Backends } | null = null;
/** After any change that all keys together count for. */
export function forgetBackends(): void {
  kept = null;
}
/** The same answer for a minute, from the same router, so a slow router doesn't slow every page. */
export async function getBackends(): Promise<Backends> {
  const router = await backendsRouter();
  if (kept && kept.from === router?.url && Date.now() - kept.at < KEEP_MS) return kept.backends;
  const backends = await readBackends(router);
  kept = { at: Date.now(), from: router?.url, backends };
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
  note: auditNoteSchema,
  set: z
    .strictObject({
      name: z.string().trim().min(1).max(40).regex(/^(?!sk-)/, "That looks like a key.").nullable(),
      limit: money,
      warn: z.number().min(1).max(100).nullable(),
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
async function toChange(db: Db, change: BackendsChange): Promise<Pick<Change, "actions"> & { body: Record<string, Prisma.InputJsonValue>; target: { targetType: string; targetId: string }; metadata: Prisma.InputJsonObject; keys: Record<string, string | null> }> {
  if ("set" in change) {
    const { failoverMax, ...set } = change.set;
    const body = { ...set, ...(failoverMax === undefined ? {} : { failover_max: failoverMax }) };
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

/** The accounts that aren't CTP's and that the platform's own key would use: with its own account, as one for everyone, or when one of those is full. */
function othersFor(backends: Backend[], uses: Record<Use, string>, own: string | null): string[] {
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

/** Takes away in the router that a backend goes on with CTP's (staff-failover.ts): the permission, where it goes and how much. */
export const NO_FAILOVER = { owner: null, failover_allowed: false, failover: null, failover_max: null };
export const NOT_YOUR_BACKEND: Refused = { ok: false, status: 403, message: "Only its owner can change this backend. Nothing changed." };
export const NEEDS_OWNER: Refused = { ok: false, status: 409, message: "This backend needs an owner first. Until it has one, it gets no new keys, and the only thing to do is turn it off. Nothing changed." };
const OWN_FAILOVER: Refused = { ok: false, status: 409, message: "What this backend does when it's full can't be changed here. Nothing changed." };
/** The limit of a backend that's turned off. Its keys stop. */
export const OFF = 0;

/** Whether this person may change these backends, and that key. */
async function refusalFor(db: Db, now: Ok, actor: BackendActor, who: Who, change: BackendsChange): Promise<Refused | null> {
  const rows = await readOwners(db);
  const owned = (id: string) => ownerIn(now, rows, id);
  if ("set" in change) {
    const owner = owned(change.backend);
    // CTP pays for that, so its owner can't, and an Admin does it in staff-failover.ts.
    if (owner.kind !== "CTP" && (change.set.failover !== undefined || change.set.failoverMax !== undefined)) return OWN_FAILOVER;
    if (owner.kind === "NONE") return !actor.admin ? NOT_YOUR_BACKEND : change.set.limit === OFF && Object.keys(change.set).length === 1 ? null : NEEDS_OWNER;
    return mayChangeBackend(actor, owner) ? null : NOT_YOUR_BACKEND;
  }
  if (!("routerId" in change)) {
    // A key that's on a backend of someone on staff doesn't leave it this way either.
    const on = accountWith(now, change.platform?.routerId ?? null);
    return actor.admin && !(on && owned(on).kind === "STAFF" && !mayChangeBackend(actor, owned(on))) ? null : NOT_YOUR_BACKEND;
  }
  const from = mayTakeKey(now, rows, actor, change.routerId);
  if (from === false) return NOT_YOUR_BACKEND;
  if (change.backend === null) return from !== null || actor.admin ? null : NOT_YOUR_BACKEND;
  const refusedTo = mayGiveKeys(now, rows, actor, change.backend);
  if (refusedTo) return refusedTo;
  if (actor.admin) return null;
  // An owner who isn't an Admin adds their own keys, and the ones they handle.
  const key = await db.routerKey.findUnique({ where: { routerId: change.routerId }, select: { userId: true } });
  if (key?.userId === actor.id) return null;
  const refused = await routerKeyRefusal(db, who, change.routerId);
  return refused ? { ok: false, status: 403, message: `${refused} Nothing changed.` } : null;
}

const ownerIn = (now: Ok, rows: readonly OwnerRow[], id: string) => ownerOf(now.backends.find((backend) => backend.id === id) ?? { id, account: null }, rows);
/** Whether this person may take the key off the backend it has now. Null when it has none of its own. Without an owner that's for an Admin. */
export function mayTakeKey(now: Ok, rows: readonly OwnerRow[], actor: BackendActor, routerId: string): boolean | null {
  const on = accountWith(now, routerId);
  const from = on && ownerIn(now, rows, on);
  return from ? mayChangeBackend(actor, from) || (from.kind === "NONE" && actor.admin) : null;
}
/** Why this person may not give keys to that backend, or null. Whose keys is another question. */
export function mayGiveKeys(now: Ok, rows: readonly OwnerRow[], actor: BackendActor, backend: string): Refused | null {
  const to = ownerIn(now, rows, backend);
  if (to.kind === "NONE") return actor.admin ? NEEDS_OWNER : NOT_YOUR_BACKEND;
  return mayAddKeys(actor, to) ? null : NOT_YOUR_BACKEND;
}

export type Ok = Extract<Backends, { state: "ok" }>;
export const accountWith = (now: Ok, key: string | null) => (key && now.backends.find(({ account }) => account?.keys.includes(key))?.id) || null;

/** Why this backend can't be anyone's but CTP's, or null. */
export async function problemWithOwner(db: Db, now: Ok, backend: string): Promise<Refused | null> {
  const full = now.backends.find(({ account }) => account?.failover === backend);
  if (full) return { ok: false, status: 409, message: `${backendName(full)} goes on with this backend when it's full. Change that first. Nothing changed.` };
  const without = now.backends.map((one) => (one.id === backend && one.account ? { ...one, account: { ...one.account, partner: true, failover: null } } : one));
  return othersFor(without, now.uses, accountWith(now, await platformKeyOf(db))).includes(backend) ? { ok: false, status: 409, message: "Everyone's keys or the platform's own key use this backend, so it has to stay CTP's. Pick another one for them first. Nothing changed." } : null;
}

/** What the platform does is only ever on CTP's own backends. Null when the change keeps it that way. */
async function problemWith(db: Db, now: Ok, change: BackendsChange): Promise<Refused | null> {
  const key = await platformKeyOf(db);
  const before = othersFor(now.backends, now.uses, accountWith(now, key));
  const backends = "set" in change ? now.backends.map((backend) => (backend.id === change.backend && backend.account ? { ...backend, account: { ...backend.account, failover: change.set.failover === undefined ? backend.account.failover : change.set.failover } } : backend)) : now.backends;
  const uses = "uses" in change ? { ...now.uses, ...change.uses } : now.uses;
  const platform = "platform" in change ? change.platform : undefined;
  const own = platform ? platform.backend : "routerId" in change && change.routerId === key ? change.backend : accountWith(now, key);
  if (othersFor(backends, uses, own).some((id) => !before.includes(id))) return { ok: false, status: 409, message: "That backend isn't CTP's, so it's only for the keys that are given to it. The platform's own key can't use it, and neither can everyone. Nothing changed." };
  if (platform && (await db.routerKey.findUnique({ where: { routerId: platform.routerId }, select: { id: true } }))) return { ok: false, status: 409, message: "That key belongs to a person or a team. Pick one that nobody has. Nothing changed." };
  if ("routerId" in change && (await isBrought(db, change.routerId))) return { ok: false, status: 409, message: "This key is for the backend that an EPL partner brought, and it can't move to another one. Nothing changed." };
  if ("routerId" in change && change.backend !== null && now.backends.find(({ id }) => id === change.backend)?.account?.partner) {
    const holder = await db.routerKey.findUnique({ where: { routerId: change.routerId }, select: { userId: true, teamId: true } });
    const partners = await db.backendOwner.count({ where: { backend: change.backend, kind: "PARTNER" } });
    const off = partners > 0 && (holder?.teamId ? await isTeamOffCohort(db, change.backend, holder.teamId) : holder?.userId ? await isOffCohort(db, change.backend, holder.userId) : false);
    if (off) return { ok: false, status: 409, message: `This ${holder?.teamId ? "team" : "fellow"} isn't in a cohort of the EPL partner who owns that backend. Say on the Cohorts page which cohorts the partner works with. Nothing changed.` };
  }
  return null;
}

export const NOT_SET_UP = { ok: false, status: 503, message: "Changing the backends isn't set up yet." } as const;

export async function changeBackends(db: Db, router: Router | null, { actorId, who, check = false, change }: { actorId: string; who: Who; check?: boolean; change: BackendsChange }, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const address = nextToKeys(router, "backends");
  if (!router || !address) return NOT_SET_UP;
  const { body, actions, target, metadata, keys } = await toChange(db, change);
  const now = await readBackends(router, fetcher);
  if (now.state !== "ok") return { ok: false, status: 503, message: "The classroom router didn't say how the backends are now, so nothing changed. Try again in a moment." };
  const problem = (await refusalFor(db, now, { id: actorId, admin: can(who, "router.accounts") }, who, change)) ?? (await problemWith(db, now, change));
  if (problem) return problem;
  // One without an owner that's turned off doesn't go on with CTP's either.
  const alone = "set" in change && change.set.limit === OFF && now.backends.find(({ id }) => id === change.backend);
  if (alone && alone.account?.failoverAllowed && ownerOf(alone, await readOwners(db)).kind === "NONE") body.backends = { [alone.id]: { limit: OFF, ...NO_FAILOVER } };
  const request = { address, body, problems: { 400: "The classroom router didn't take this. A backend that isn't CTP's can't be the one for everyone, a failover, or have one. Nothing changed.", 404: "The classroom router doesn't have that key." } };
  if (check) return checkChange(router, request, fetcher);
  const result = await makeChange(db, router, { ...request, actions, audit: { actorId, ...target, metadata, note: "set" in change ? change.note : undefined }, check: toBackends }, fetcher);
  if (!result.ok) return result;
  try {
    if ("platform" in change && change.platform) await pickPlatformKey(db, change.platform.routerId);
    for (const [routerId, backend] of Object.entries(keys)) await recordBackendOf(db, routerId, backend);
    // Keys that share their limits move together, so the rest of the same person or team can have moved too.
    const holder = "routerId" in change ? await db.routerKey.findUnique({ where: { routerId: change.routerId }, select: { userId: true, teamId: true } }) : null;
    const rest = holder && "routerId" in change ? await db.routerKey.findMany({ where: { userId: holder.userId, teamId: holder.teamId, routerId: { not: change.routerId } }, select: { routerId: true } }) : [];
    // One that's off for good doesn't use a backend anymore, also when the router still lists it there.
    const off = rest.length > 0 ? await db.auditLog.findMany({ where: { action: "router_key.turned_off", targetType: "router_key", targetId: { in: rest.map(({ routerId }) => routerId) } }, select: { targetId: true } }) : [];
    const others = (await withoutBrought(db, rest)).filter(({ routerId }) => !off.some(({ targetId }) => targetId === routerId));
    const after = others.length > 0 ? await readBackends(router, fetcher) : null;
    if (after && after.state !== "ok") throw new Error("the router didn't say which keys moved");
    for (const { routerId } of others) await recordBackendOf(db, routerId, after ? accountWith(after, routerId) : null);
  } catch {
    logError("router.backend_change.not_saved");
    return { ok: false, status: 503, message: "The classroom router did it, but we couldn't save our own note of it. Reload the page and save it again." };
  }
  return result;
}
