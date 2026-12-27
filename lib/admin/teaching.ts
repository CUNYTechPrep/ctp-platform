// Making someone an instructor or a TA of a track, and taking that away. The people who manage the staff of the track do
// it, for one track at a time. The role alone opens nothing: it also takes a place in a section (lib/teaching.ts).
// Server only.

import { z } from "zod";

import type { Db } from "../auth/store";
import { canCombine } from "../auth/policy";
import type { TrackName } from "../permissions";
import { hasRole, rolesOf } from "../roles";
import { semesterNow } from "../semesters";
import { sameTeaching, storedTeaching, TEACHING, TEACHING_ROLES, tidyTeaching, type Teaching, type TeachingRole } from "../teaching";
import { trackScope } from "./audit-scopes";
import { CANNOT_COMBINE, sameRoles } from "./role-change";
import { lockFor, NOT_STAFF_NOW, writeRoles } from "./roles";
import { teachingAudit, teachingChanges, teachingProblem, teachingSchema, withTeaching } from "./teaching-change";
import { writeAudit } from "./write-audit";

/** A change says what the page showed, so nobody undoes a change they haven't seen. */
export const teachingChangeSchema = z.object({ userId: z.string().min(1).max(64), from: teachingSchema, to: teachingSchema }).strict();

export type TeachingResult = { ok: true } | { ok: false; status: 403 | 404 | 409; message: string };

export async function changeTeaching(db: Db, { actorId, userId, from, to: asked }: { actorId: string; userId: string; from: Teaching; to: Teaching }): Promise<TeachingResult> {
  const to = tidyTeaching(asked);
  return db.$transaction(async (tx): Promise<TeachingResult> => {
    const actor = await lockFor(tx, ["admin.open"], actorId, [userId]);
    if (!actor) return { ok: false, status: 403, message: NOT_STAFF_NOW };
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, status: true, teachingTracks: TEACHING } });
    // An account without a role gets its first one from an invitation.
    if (!user || user.role === null || user.status === "CLOSED") return { ok: false, status: 404, message: "There's no such account." };
    const roles = rolesOf(user);
    const now = storedTeaching(roles, user.teachingTracks);
    if (!sameTeaching(now, from)) return { ok: false, status: 409, message: "This changed since you opened the page. It shows the latest now, so look again." };
    if (sameTeaching(now, to)) return { ok: false, status: 409, message: "They have this already, so nothing changed." };
    const problem = teachingProblem({ actor, from: now, to, isSelf: actorId === userId });
    if (problem) return { ok: false, status: 403, message: problem };
    const next = withTeaching(roles, to);
    if (!canCombine(next)) return { ok: false, status: 409, message: CANNOT_COMBINE };
    if (!sameRoles(roles, next)) await writeRoles(tx, { actorId, source: "admin", changes: [{ userId, from: roles, to: next }] });
    const tracks = { instructor: to.INSTRUCTOR, ta: to.TA };
    await tx.teachingTracks.upsert({ where: { userId }, update: tracks, create: { userId, ...tracks } });
    await writeAudit(tx, teachingAudit({ actorId, userId, from: now, to }), [...new Set(teachingChanges(now, to).map(({ track }) => trackScope(track)))]);
    return { ok: true };
  });
}

export type Teacher = { id: string; name: string; email: string; teaching: Teaching; /** The sections of the track they have a place in now. */ sections: string[] };
export type TrackTeaching = Record<TeachingRole, Teacher[]> & { /** They have a place in a section of the track that doesn't count, because they don't have the role. */ waiting: (Teacher & { role: TeachingRole })[] };

/** Who teaches or is a TA of a track, by name. */
export async function trackTeaching(db: Db, track: TrackName, now = new Date()): Promise<TrackTeaching> {
  const here = { section: { track, semester: semesterNow(now) } };
  const rows = await db.user.findMany({
    where: { status: "ACTIVE", role: { not: null }, OR: [...TEACHING_ROLES.map((role) => ({ AND: [hasRole(role), { teachingTracks: { is: role === "INSTRUCTOR" ? { instructor: { has: track } } : { ta: { has: track } } } }] })), { sectionMemberships: { some: { role: { in: [...TEACHING_ROLES] }, ...here } } }] },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, email: true, role: true, extraRoles: true, teachingTracks: TEACHING, sectionMemberships: { where: here, orderBy: { section: { name: "asc" } }, select: { role: true, section: { select: { name: true } } } } },
  });
  // A section deleted while this reads can be gone already.
  const people = rows.map(({ id, name, email, teachingTracks, sectionMemberships, ...user }) => ({ id, name: name.trim() || email, email, teaching: storedTeaching(rolesOf(user), teachingTracks), places: sectionMemberships.filter(({ section }) => section) }));
  const as = (role: TeachingRole, has: boolean) =>
    people
      .filter(({ teaching, places }) => teaching[role].includes(track) === has && (has || places.some((place) => place.role === role)))
      .map(({ places, ...person }) => ({ ...person, role, sections: places.filter((place) => place.role === role).map(({ section }) => section.name) }));
  return { INSTRUCTOR: as("INSTRUCTOR", true), TA: as("TA", true), waiting: TEACHING_ROLES.flatMap((role) => as(role, false)) };
}
