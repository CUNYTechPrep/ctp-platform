// Which of the classroom router's keys is whose. The route checks that it's staff who asks.

import { z } from "zod";

import type { Db } from "../auth/store";
import { isOffCohort } from "../cohorts/partners";
import { droppedOut, droppedOutAmong, isDroppedOut } from "../cohorts/dropped";
import { looksAfter } from "../semesters";
import { hasRole, rolesOf } from "../roles";
import { fellowPlaces, mayHandleKeys } from "../admin/scope";
import { can, fellowsOf, type Who } from "../permissions";
import { ownedAccountOf, recordNewHolder } from "./backend-keys";
import { PLATFORM_KEY, platformKeyOf } from "./platform-key";
import { trackScope } from "../admin/audit-scopes";
import { writeAudits } from "../admin/write-audit";

/** CODE is for Claude Code and nothing else. MODELS is for the router's other models. */
export const KEY_KINDS = ["CODE", "MODELS"] as const;
export type KeyKind = (typeof KEY_KINDS)[number];

/** The router's id for a key. Never the key, which starts with sk-. */
export const routerIdSchema = z.string().regex(/^(?!sk-)[\w-]{1,32}$/, "That has to be the id of a key, not the key.");
export const linkKeySchema = z.object({ routerId: routerIdSchema, kind: z.enum(KEY_KINDS), userId: z.string().min(1).max(64).nullable(), /** The team that owns it. Null is nobody's, and without it that stays as it is. */ teamId: z.string().min(1).max(64).nullable().optional() });

export type KeyHolder = {
  id: string;
  name: string;
  /** Their GitHub login, or their email without one. It tells two people with one name apart. */
  handle: string;
  /** Why they can have a key. Null for someone who can't get another one, like a fellow who's an alum now. */
  as: "Fellow" | "Staff" | "TA" | "Instructor" | null;
  /** The one who looks may make, link, stop and change their keys. */
  mine: boolean;
  /** The router's ids. */
  keys: string[];
  /** The ones of these that a team owns. `mine` is like the one above, for that key. */
  teamKeys?: { routerId: string; id: string; name: string; mine: boolean }[];
};
type Refusal = { ok: false; status: 404 | 409; message: string };
export type LinkResult = { ok: true } | Refusal;

/** The router's ids of someone's keys. The page checks who's asking. */
export async function keysOf(db: Db, userId: string): Promise<{ routerId: string; kind: KeyKind }[]> {
  return db.routerKey.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { routerId: true, kind: true } });
}

const active = { status: "ACTIVE" } as const;
/**
 * Who can get a key: fellows, staff, and whoever is a TA or an instructor now. Alumni, mentors and
 * partners can't by that role alone. It's the same rule as `inProgram` in lib/homework/access.ts.
 */
export const canHaveKey = (now: Date) => ({ ...active, OR: [{ ...hasRole("FELLOW"), NOT: droppedOut(now) }, hasRole("STAFF"), { role: { not: null }, sectionMemberships: { some: looksAfter(now) } }] });

/** Everyone who can get a key, and whoever still has one from before. */
export async function listKeyHolders(db: Db, now = new Date(), who: Who | null = null): Promise<KeyHolder[]> {
  const rows = await db.user.findMany({
    where: { OR: [canHaveKey(now), { routerKeys: { some: {} } }] },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, email: true, githubLogin: true, role: true, extraRoles: true, status: true, routerKeys: { select: { routerId: true, team: { select: { id: true, name: true, track: true } } } }, cohortMemberships: fellowPlaces(now), sectionMemberships: { where: looksAfter(now), select: { role: true } } },
  });
  const dropped = await droppedOutAmong(db, rows.map(({ id }) => id), now);
  return rows.map(({ id, name, email, githubLogin, status, routerKeys, cohortMemberships, sectionMemberships: sections, ...user }) => {
    const roles = rolesOf(user);
    const section = roles.length === 0 ? null : sections.some(({ role }) => role === "INSTRUCTOR") ? "Instructor" : sections.length > 0 ? "TA" : null;
    const as = status !== "ACTIVE" ? null : roles.includes("STAFF") ? "Staff" : (section ?? (roles.includes("FELLOW") && !dropped.has(id) ? "Fellow" : null));
    const mine = who !== null && mayHandleKeys(who, roles, cohortMemberships, now) === null;
    const teamKeys = routerKeys.flatMap(({ routerId, team }) => (team ? [{ routerId, id: team.id, name: team.name, mine: mine || (who !== null && can(who, fellowsOf(team.track))) }] : []));
    return { id, name, handle: githubLogin ?? email, as, mine, keys: routerKeys.map(({ routerId }) => routerId), ...(teamKeys.length > 0 ? { teamKeys } : {}) };
  });
}

export const DROPPED = "This fellow was dropped from their cohort, so they can't have a key that works. Undo that on the cohort's page first.";

/** Why this account can't get a key, or null when it can. */
export async function refusalFor(db: Pick<Db, "user">, userId: string, now = new Date()): Promise<Refusal | null> {
  if (await db.user.findFirst({ where: { id: userId, AND: [canHaveKey(now)] }, select: { id: true } })) return null;
  if (!(await db.user.findUnique({ where: { id: userId }, select: { id: true } }))) return { ok: false, status: 404, message: "There's no such account." };
  if (await isDroppedOut(db, userId, now)) return { ok: false, status: 409, message: DROPPED };
  return { ok: false, status: 409, message: "Only fellows, TAs, instructors and staff can have a key." };
}

/** Gives a key to someone, moves it to another one, or with no `userId` takes it off whoever has it. With `teamId` it also says which team owns it. */
export async function linkKey(db: Db, { actorId, routerId, kind, userId, teamId }: { actorId: string; routerId: string; kind: KeyKind; userId: string | null; teamId?: string | null }): Promise<LinkResult> {
  return db.$transaction(async (tx): Promise<LinkResult> => {
    // Two people can press the button at once. The second waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
    const before = await tx.routerKey.findUnique({ where: { routerId }, select: { id: true, userId: true, kind: true, team: { select: { id: true, name: true, track: true } } } });
    const owned = before?.team ?? null;
    const team = userId === null ? null : teamId === undefined || teamId === owned?.id ? owned : teamId === null ? null : await tx.team.findUnique({ where: { id: teamId }, select: { id: true, name: true, track: true } });
    if (userId && teamId && !team) return { ok: false, status: 404, message: "There's no such team." };
    if (team && (before?.kind ?? kind) !== "MODELS") return { ok: false, status: 409, message: "Only a key for the models can be a team's. A key for Claude Code is for one person." };
    const moved = userId !== null && team?.id !== owned?.id;
    const written = async (keyId: string) => {
      // The team that had it isn't behind the key anymore, so its track is said here.
      if (moved) await writeAudits(tx, [{ actorId, action: "router_key.team_set", targetType: "router_key", targetId: routerId, metadata: { keyId, routerId, from: owned?.name ?? null, to: team?.name ?? null } }], owned ? [trackScope(owned.track)] : []);
    };
    if ((before?.userId ?? null) === userId) {
      if (before && moved) {
        await tx.routerKey.update({ where: { id: before.id }, data: { teamId: team?.id ?? null } });
        await written(before.id);
      }
      return { ok: true };
    }
    if (userId && (await platformKeyOf(tx)) === routerId) return PLATFORM_KEY;
    if (userId) {
      const refusal = await refusalFor(tx, userId);
      if (refusal) return refusal;
      const owned = await ownedAccountOf(tx, routerId);
      if (owned?.staff && owned.staff !== actorId) return { ok: false, status: 409, message: "This key uses the model backend of someone on staff. They have to take it off their backend first." };
      if (owned && !owned.staff && (await isOffCohort(tx, owned.backend, userId))) return { ok: false, status: 409, message: "This key uses the backend of an EPL partner, and this fellow isn't in one of their cohorts. On the Model backends page, give the key back to the usual backends first." };
    }
    // The same key keeps its id when it moves to someone else.
    let id = before?.id ?? "";
    if (before && userId) await tx.routerKey.update({ where: { id }, data: { userId, teamId: team?.id ?? null, pausedByDrop: false, pausedByCohortId: null } });
    else if (before) await tx.routerKey.delete({ where: { id } });
    else if (userId) id = (await tx.routerKey.create({ data: { routerId, kind, userId, teamId: team?.id ?? null }, select: { id: true } })).id;
    await recordNewHolder(tx, routerId);
    const metadata = { keyId: id, routerId };
    await writeAudits(tx, [
      ...(before ? [{ actorId, action: "router_key.taken_off", targetType: "user", targetId: before.userId, metadata }] : []),
      ...(userId ? [{ actorId, action: "router_key.given", targetType: "user", targetId: userId, metadata }] : []),
    ]);
    await written(id);
    return { ok: true };
  });
}
