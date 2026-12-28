// What a drop does. A fellow who was dropped from a cohort keeps their account and what they turned in there, and
// nothing else that comes with being a fellow. What another role gives them stays: an alum, a mentor, staff, or a
// TA or an instructor now. Being a fellow in another cohort that's going on does, too.
// Every query about it is made here. Nothing is stored apart from the drop itself (`droppedAt`).

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { goingOn } from "../going-on";
import { TRACKS } from "../permissions";
import { semesterNow } from "../semesters";
import { hasRole } from "../roles";
import { TEACHING_ROLES } from "../teaching";

type Reads = Pick<Db, "user"> | Prisma.TransactionClient;

/** A place as a fellow that counts now. */
export const activePlace = (now: Date) => ({ role: "FELLOW" as const, droppedAt: null, cohort: goingOn(now) });

/** Dropped, and not a fellow anywhere else. */
export const droppedOut = (now: Date) => ({ cohortMemberships: { some: { role: "FELLOW" as const, droppedAt: { not: null } }, none: activePlace(now) } }) satisfies Prisma.UserWhereInput;

/** An instructor or a TA now: they have the role in a track, and a place in one of its sections. */
export const teachesOrHelps = (now: Date) =>
  ({ OR: TEACHING_ROLES.flatMap((role) => TRACKS.map((track) => ({ AND: [hasRole(role), { teachingTracks: { is: role === "INSTRUCTOR" ? { instructor: { has: track } } : { ta: { has: track } } } }, { sectionMemberships: { some: { role, section: { track, semester: semesterNow(now) } } } }] }))) }) satisfies Prisma.UserWhereInput;

/** The ones whose profile only staff can open: they were dropped, and no other role gives them a profile. */
export const hiddenByDrop = (now: Date) => ({ ...hasRole("FELLOW"), NOT: [teachesOrHelps(now), hasRole("STAFF"), hasRole("ALUMNI"), hasRole("MENTOR"), hasRole("EPL_PARTNER")], ...droppedOut(now) }) satisfies Prisma.UserWhereInput;

/** Not dropped from this cohort. */
export const notDroppedFrom = (cohortId: string) => ({ cohortMemberships: { none: { cohortId, droppedAt: { not: null } } } }) satisfies Prisma.UserWhereInput;
/** The same for a place in one of its sections, which can be waiting for someone's first sign-in. */
export const stillHere = (cohortId: string) => ({ OR: [{ userId: null }, { user: notDroppedFrom(cohortId) }] }) satisfies Prisma.SectionMemberWhereInput;

const among = async (db: Reads, userIds: readonly string[], where: Prisma.UserWhereInput) => new Set((await (db as Db).user.findMany({ where: { AND: [{ id: { in: [...userIds] } }, where] }, select: { id: true } })).map(({ id }) => id));

export const isDroppedOut = async (db: Reads, userId: string, now = new Date()) => (await among(db, [userId], droppedOut(now))).has(userId);
export const teachesOrHelpsNow = async (db: Reads, userId: string, now = new Date()) => (await among(db, [userId], teachesOrHelps(now))).has(userId);
export const droppedOutAmong = (db: Reads, userIds: readonly string[], now: Date) => among(db, userIds, droppedOut(now));
export const isHiddenByDrop = async (db: Reads, userId: string, now = new Date()) => (await among(db, [userId], hiddenByDrop(now))).has(userId);

/** The ones who can still have a router key without their place in this cohort. */
export const keepKeysWithout = (db: Reads, userIds: readonly string[], cohortId: string, now: Date) =>
  among(db, userIds, { OR: [hasRole("STAFF"), teachesOrHelps(now), { cohortMemberships: { some: { ...activePlace(now), cohortId: { not: cohortId } } } }] });
