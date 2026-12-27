// Giving badges and taking them away. The route checks that it's staff who asks.

import type { Db } from "../auth/store";
import { isGoingOn } from "../going-on";
import { PLACE_TRACKS, trackGroups, tracksOf } from "../semesters";
import { managesFellow, type Manager } from "../admin/managers";
import { hasRole, rolesOf } from "../roles";
import { badgesFrom, isOnLadder, levelLabel, LEVELS, ROLE_BADGES, type BadgeChange } from "./badges";
import { writeAudit } from "../admin/write-audit";

export const BADGES_PAGE_SIZE = 50;

const BADGE_SELECT = { kind: true, level: true } as const;

export type ChangeResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

const CHANGED_MEANWHILE = "Their badges changed since you opened this page. It shows the latest now, so look again.";

/** Makes one change and writes it to the audit log, or does neither. */
export async function changeBadge(db: Db, { actorId, userId, change, note }: { actorId: string; userId: string; change: BadgeChange; note?: string }): Promise<ChangeResult> {
  return db.$transaction(async (tx): Promise<ChangeResult> => {
    // Two people can press the button at once. The second waits here, and then sees what the first did.
    // The audit row needs the actor's row too, so both are locked, in the order lib/admin/roles.ts does it.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ANY(${[actorId, userId]}) ORDER BY id FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, status: true, badges: { select: BADGE_SELECT } } });
    if (!user) return { ok: false, status: 404, message: "There's no such account." };

    if (user.status === "CLOSED") return { ok: false, status: 409, message: "This account is closed." };
    const now = badgesFrom(user.badges);
    const gives = change.kind === "LEVEL" ? change.to > change.from : change.give;
    if (gives && !rolesOf(user).includes("FELLOW")) return { ok: false, status: 409, message: "Only fellows can be given a badge." };
    if (change.kind === "LEVEL" ? now.level !== change.from : now.roles.includes(change.kind) === change.give) return { ok: false, status: 409, message: CHANGED_MEANWHILE };

    const { kind } = change;
    const level = change.kind === "LEVEL" ? change.to : null;
    if (level === null && !gives) await tx.badge.deleteMany({ where: { userId, kind } });
    // Going up or down a level leaves their switch as it is. FE1 has a row only while it's shown.
    else if (level === 1) {
      await tx.badge.deleteMany({ where: { userId, kind, shown: false } });
      await tx.badge.updateMany({ where: { userId, kind }, data: { level } });
    } else await tx.badge.upsert({ where: { userId_kind: { userId, kind } }, update: { level }, create: { userId, kind, level } });

    await writeAudit(tx, {
      actorId,
      action: gives ? "badge.given" : "badge.taken_away",
      targetType: "user",
      targetId: userId,
      metadata: change.kind === "LEVEL" ? { badge: kind, from: levelLabel(change.from), to: levelLabel(change.to) } : { badge: kind },
      note,
    });
    return { ok: true };
  });
}

/** Shows someone's own badge on their profile, or hides it. False when they don't have it, or not anymore. */
export async function setBadgeShown(db: Db, { userId, badge, shown }: { userId: string; badge: string; shown: boolean }): Promise<boolean> {
  const level = LEVELS.find((each) => levelLabel(each) === badge);
  const role = ROLE_BADGES.find((each) => each === badge);
  if (!level && !role) return false;
  if (level === 1) return showFirstLevel(db, userId, shown);
  const { count } = await db.badge.updateMany({ where: { userId, ...(role ? { kind: role } : { kind: "LEVEL", level }) }, data: { shown } });
  return count === 1;
}

/** Nobody gives FE1, so showing it makes the row and hiding it takes the row away. False when they aren't on the ladder, or are past FE1. */
async function showFirstLevel(db: Db, userId: string, shown: boolean): Promise<boolean> {
  return db.$transaction(async (tx) => {
    // As in changeBadge, so a level that staff give right now isn't lost.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, cohortMemberships: { select: { role: true } }, badges: { select: BADGE_SELECT } } });
    if (!user || badgesFrom(user.badges).level !== 1) return false;
    // Someone who lost the Fellow role while it was shown can still hide it.
    const has = user.badges.some(({ kind }) => kind === "LEVEL");
    if (!has && !isOnLadder(rolesOf(user), user.cohortMemberships.map(({ role }) => role))) return false;
    await tx.badge.deleteMany({ where: { userId, kind: "LEVEL" } });
    if (shown) await tx.badge.create({ data: { userId, kind: "LEVEL", level: 1, shown } });
    return true;
  });
}

/** Every fellow, and whoever still has a badge from when they were one, by name. */
export async function listBadgeHolders(db: Db, { q, page: asked = 1, now = new Date(), manager, taught = false }: { q?: string; page?: number; now?: Date; /** Who looks. */ manager: Manager; /** Only the fellows they manage as an instructor. */ taught?: boolean }) {
  const page = Math.max(1, asked);
  const where = {
    OR: [{ ...hasRole("FELLOW"), status: "ACTIVE" as const }, { badges: { some: { OR: [{ level: null }, { level: { gt: 1 } }] } } }],
    AND: [
      ...(taught ? [{ cohortMemberships: { some: { role: "FELLOW" as const, droppedAt: null, OR: manager.teaches.map(({ cohortId, semesterId, track }) => ({ cohortId, tracks: { some: { semesterId, track } } })) } } }] : []),
      ...(q ? [{ OR: [{ name: { contains: q, mode: "insensitive" as const } }, { githubLogin: { contains: q, mode: "insensitive" as const } }] }] : []),
    ],
  };
  const [total, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * BADGES_PAGE_SIZE,
      take: BADGES_PAGE_SIZE,
      select: { id: true, name: true, githubLogin: true, role: true, extraRoles: true, badges: { select: BADGE_SELECT }, cohortMemberships: { orderBy: [{ cohort: { startsOn: "asc" } }, { cohort: { createdAt: "asc" } }], select: { role: true, cohortId: true, tracks: PLACE_TRACKS.tracks, cohort: { select: { name: true, endsOn: true, semesters: PLACE_TRACKS.cohort.select.semesters } } } } },
    }),
  ]);
  return {
    total,
    page,
    rows: rows.map(({ badges, cohortMemberships, role, extraRoles, ...person }) => {
      const places = cohortMemberships.filter(({ role: as, cohort }) => as === "FELLOW" && isGoingOn(cohort, now));
      return { ...person, roles: rolesOf({ role, extraRoles }), badges: badgesFrom(badges), cohorts: cohortMemberships.map(({ cohort }) => cohort.name), tracks: tracksOf(trackGroups(places, now)), /** Whoever looks may change their badges. */ mine: managesFellow(manager, places, now) };
    }),
  };
}
