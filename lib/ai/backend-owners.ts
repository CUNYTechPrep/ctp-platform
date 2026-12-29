// Who owns an account of the classroom router: CTP, one person on staff, or one EPL partner (`backend_owners`).
// The router only knows whether it's CTP's, and keeps every other one apart from what everyone uses. Both are asked
// every time, and what the router says isn't kept from before.
// Server only.

import { z } from "zod";

import type { Db } from "../auth/store";
import { fellowsOfPartner, teamsInCohortsOf } from "../cohorts/partners";
import { rolesOf } from "../roles";
import { recordBackendOf } from "./backend-keys";
import { mayChangeOwner, ownerMark, ownerOf, type BackendActor, type Backends, type OwnedBy } from "./backends";
import type { Router } from "./create-router-key";
import { canOwn, readOwners } from "./owner-rows";
import { checkChange, makeChange, nextToKeys, type Refused, type SaveResult } from "./router-change";
import { accountIdSchema, NO_FAILOVER, NOT_SET_UP, NOT_YOUR_BACKEND, problemWithOwner, readBackends, toBackends } from "./router-backends";
import { stopFailover } from "./staff-failover";
import { logError } from "../observability/log";

export const ownerSchema = z.strictObject({
  backend: accountIdSchema,
  owner: z.union([z.strictObject({ kind: z.literal("CTP") }), z.strictObject({ kind: z.enum(["STAFF", "PARTNER"]), userId: z.string().min(1).max(64) })]),
  /** The owner that the page showed. */
  seen: z.string().max(2000),
});
export type NewOwner = z.infer<typeof ownerSchema>["owner"];

export type Owned = { state: "ok"; /** The ones they own now. */ backends: Extract<Backends, { state: "ok" }>["backends"]; /** When each of them became theirs, by the account's id. */ since: ReadonlyMap<string, Date> } | { state: "unavailable"; /** Theirs, if they still are. Nothing else about them is known now. */ ids: string[] };
/** The accounts that an EPL partner owns now. The router is only asked for someone who's an owner. */
export async function ownedBy(db: Db, router: Router | null, userId: string, fetcher: typeof fetch = fetch): Promise<Owned> {
  const rows = await db.backendOwner.findMany({ where: { userId, kind: "PARTNER", user: canOwn("PARTNER") }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { backend: true, createdAt: true } });
  const since = new Map(rows.map(({ backend, createdAt }) => [backend, createdAt]));
  if (rows.length === 0) return { state: "ok", backends: [], since };
  const now = await readBackends(router, fetcher);
  if (now.state !== "ok") return { state: "unavailable", ids: rows.map(({ backend }) => backend) };
  return { state: "ok", backends: rows.flatMap(({ backend }) => now.backends.filter(({ id, account }) => id === backend && account?.partner === true)), since };
}

const LOST: Refused = { ok: false, status: 409, message: "Only someone on staff or an EPL partner with an open account can own a backend. Nothing changed." };

/** The keys on this account that a partner couldn't be given: of fellows and teams that aren't in a cohort of theirs. */
async function keysThatGo(db: Db, partnerId: string, keys: readonly string[]): Promise<{ routerId: string; who: string }[]> {
  const held = await db.routerKey.findMany({ where: { routerId: { in: [...keys] } }, orderBy: { createdAt: "asc" }, select: { routerId: true, team: { select: { id: true, name: true } }, user: { select: { id: true, name: true, role: true, extraRoles: true } } } });
  const now = new Date();
  const [fellows, teams] = await Promise.all([fellowsOfPartner(db, partnerId, held.flatMap(({ user }) => user?.id ?? []), now), teamsInCohortsOf(db, partnerId, held.flatMap(({ team }) => team?.id ?? []), now)]);
  return held.flatMap(({ routerId, team, user }) => {
    if (team) return teams.has(team.id) ? [] : [{ routerId, who: `${team.name} (team)` }];
    return user && rolesOf(user).includes("FELLOW") && !fellows.has(user.id) ? [{ routerId, who: user.name.trim() || `Key ${routerId}` }] : [];
  });
}

/** For the audit log, which looks up the names. */
const wordsOf = (owned: OwnedBy) => ("person" in owned ? { kind: owned.kind, users: [owned.person.id] } : "people" in owned ? { kind: "PARTNER", users: owned.people.map(({ id }) => id) } : { kind: owned.kind, users: [] });

/** Gives a backend another owner. With `check` nothing changes, and the answer says which keys wouldn't use it anymore. */
export async function setOwner(db: Db, router: Router | null, { actor, check = false, backend, owner, seen }: { actor: BackendActor; check?: boolean } & z.infer<typeof ownerSchema>, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const address = nextToKeys(router, "backends");
  if (!router || !address) return NOT_SET_UP;
  const now = await readBackends(router, fetcher);
  if (now.state !== "ok") return { ok: false, status: 503, message: "The classroom router didn't say how the backends are now, so nothing changed. Try again in a moment." };
  const one = now.backends.find(({ id }) => id === backend);
  if (!one?.account) return { ok: false, status: 404, message: "The classroom router doesn't have that backend." };
  const before = ownerOf(one, await readOwners(db));
  if (!mayChangeOwner(actor, before)) return NOT_YOUR_BACKEND;
  if (ownerMark(before) !== seen) return { ok: false, status: 409, message: "The owner changed since you opened this page. It shows the latest now, so look again." };
  if (owner.kind === "CTP" ? before.kind === "CTP" : "person" in before && before.kind === owner.kind && before.person.id === owner.userId) return { ok: false, status: 409, message: "That's its owner already." };
  if (owner.kind !== "CTP") {
    if (!(await db.user.findFirst({ where: { id: owner.userId, ...canOwn(owner.kind) }, select: { id: true } }))) return LOST;
    const problem = await problemWithOwner(db, now, backend);
    if (problem) return problem;
  }
  const gone = owner.kind === "PARTNER" ? await keysThatGo(db, owner.userId, one.account.keys) : [];
  const settings = owner.kind === "CTP" ? { partner: false, owner_limit: null } : { partner: true, owner_limit: null, failover: null, failover_max: null };
  // Whoever has it next, CTP doesn't go on paying for it.
  const ends = one.account.failoverAllowed === null ? {} : NO_FAILOVER;
  const request = {
    address,
    body: { backends: { [backend]: { ...settings, ...ends } }, ...(gone.length > 0 ? { keys: Object.fromEntries(gone.map(({ routerId }) => [routerId, null])) } : {}) },
    problems: { 400: "The classroom router didn't take this. A backend that isn't CTP's can't be the one for everyone, a failover, or have one. Nothing changed.", 404: "The classroom router doesn't have one of the keys anymore. Reload the page." },
  };
  const stops = gone.length > 0 ? { stops: gone.map(({ who }) => who) } : {};
  if (check) {
    const result = await checkChange(router, request, fetcher);
    return result.ok ? { ...result, ...stops } : result;
  }
  const [from, to] = [wordsOf(before), { kind: owner.kind, users: owner.kind === "CTP" ? [] : [owner.userId] }];
  const start = new Date();
  const result = await makeChange(
    db,
    router,
    {
      ...request,
      audit: { actorId: actor.id, targetType: "router_backend", targetId: backend, metadata: { from: from.kind, fromUsers: from.users, to: to.kind, toUsers: to.users, keys: gone.length, ...(one.account.failoverAllowed ? { failoverEnded: true } : {}) } },
      actions: { asked: "router_backend.owner_change_asked", changed: "router_backend.owner_changed", refused: "router_backend.owner_change_refused" },
      check: (answer) => {
        const after = toBackends(answer).backends.find(({ id }) => id === backend);
        if (after?.account?.partner !== settings.partner || after.ownerLimit !== null) throw new Error("not this change");
      },
    },
    fetcher,
  );
  if (!result.ok) return result;
  try {
    const kept = await keepOwner(db, backend, owner, start);
    for (const { routerId } of gone) await recordBackendOf(db, routerId, null);
    if (!kept) return { ok: false, status: 409, message: "They can't own a backend anymore since just now, so this one needs an owner. Pick someone else." };
    // An Admin can have turned it on for the owner before, while this was being saved.
    if (one.account.failoverAllowed !== null && !(await stopFailover(db, router, { actorId: actor.id, backend }, fetcher))) return { ok: false, status: 502, message: "The owner changed. The classroom router didn't confirm that this backend stops when it's full, so reload the page and look at that." };
  } catch {
    logError("router.backend_owner.not_saved");
    return { ok: false, status: 503, message: "The classroom router did it, but we couldn't save who the owner is. Reload the page and save it again." };
  }
  return { ...result, ...stops };
}

/** One row for each backend. False when the new owner lost the role in the meantime. */
const keepOwner = (db: Db, backend: string, owner: NewOwner, since: Date): Promise<boolean> =>
  db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('backend-owners'))::text`;
    if (owner.kind === "CTP") {
      await tx.backendOwner.deleteMany({ where: { backend } });
      return true;
    }
    const { kind, userId } = owner;
    // Their roles can't change until this is done.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const able = (await tx.user.count({ where: { id: userId, ...canOwn(kind) } })) > 0;
    // Someone who was one of several stays its owner from the day they became one.
    await tx.backendOwner.deleteMany({ where: { backend, ...(able ? { NOT: { userId, kind } } : {}) } });
    if (able && (await tx.backendOwner.count({ where: { backend } })) === 0) await tx.backendOwner.create({ data: { backend, userId, kind, createdAt: since } });
    return able;
  });

/** A partner's own limit for an account that they own. Any other account is a 404, the same as one that doesn't exist. */
export async function saveOwnerLimit(db: Db, router: Router | null, { actorId, backend, limit }: { actorId: string; backend: string; limit: number | null }, fetcher: typeof fetch = fetch): Promise<{ ok: true; over: boolean } | Extract<SaveResult, { ok: false }>> {
  const address = nextToKeys(router, "backends");
  if (!router || !address) return NOT_SET_UP;
  const owned = await ownedBy(db, router, actorId, fetcher);
  if (owned.state !== "ok") return { ok: false, status: 503, message: "We can't reach the account right now, so nothing changed. Try again in a minute." };
  if (!owned.backends.some(({ id }) => id === backend)) return { ok: false, status: 404, message: "There's no such account." };
  let over = false;
  const result = await makeChange(
    db,
    router,
    {
      address,
      body: { backends: { [backend]: { owner_limit: limit } } },
      audit: { actorId, targetType: "router_backend", targetId: backend, metadata: { limit } },
      actions: { asked: "router_backend.owner_limit_change_asked", changed: "router_backend.owner_limit_changed", refused: "router_backend.owner_limit_change_refused" },
      problems: { 400: "Type an amount from $0 to $100,000." },
      check: (answer) => {
        const now = toBackends(answer).backends.find(({ id }) => id === backend);
        if (!now?.account?.partner || now.ownerLimit !== limit) throw new Error("not this change");
        over = now.over > 0;
      },
    },
    fetcher,
  );
  return result.ok ? { ok: true, over } : result;
}
