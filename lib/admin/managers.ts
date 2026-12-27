// Who manages the badges and teams of fellows: the staff of a track (lib/permissions.ts), and its instructors. An
// instructor does that for the track they teach, in the cohort they teach it now. It ends with the semester, and it
// comes without router keys, and without the admin pages.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { can, canLookAfter, fellowsOf, type TrackName, type Who } from "../permissions";
import { rolesOf } from "../roles";
import { runningTerm, semesterNow, trackGroups, type PlaceTracks } from "../semesters";
import { placesThatCount, storedTeaching, TEACHING, type TeachingRole } from "../teaching";
import { loadWho, lockAccounts } from "./roles";
import { canAny, fellowPlaces, OTHER_TRACK, TRACK_FELLOWS } from "./scope";

type Reads = Db | Prisma.TransactionClient;

export type Teaches = { cohortId: string; semesterId: string; track: TrackName };
export type Manager = Who & { /** Where they're an instructor now. */ teaches: readonly Teaches[] };

/** The places someone has now as an instructor or a TA. Nothing without the role in that track, and nothing of a semester that isn't running. */
export async function teachingNow(db: Reads, userId: string, now: Date): Promise<(Teaches & { role: TeachingRole })[]> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      extraRoles: true,
      status: true,
      teachingTracks: TEACHING,
      sectionMemberships: { where: { section: { semester: semesterNow(now) } }, select: { role: true, section: { select: { cohortId: true, semesterId: true, track: true, semester: { select: { term: true } }, cohort: { select: { semesters: { select: { term: true, startsOn: true } } } } } } } },
    },
  });
  if (user?.status !== "ACTIVE") return [];
  const counting = placesThatCount(user.sectionMemberships, storedTeaching(rolesOf(user), user.teachingTracks), ({ role, section }) => ({ role, semesterId: section.semesterId, track: section.track }));
  return counting.flatMap(({ role, section: { cohortId, semesterId, track, semester, cohort } }) => {
    const running = runningTerm(cohort.semesters, now);
    return role !== "FELLOW" && (running === null || running === semester.term) ? [{ role, cohortId, semesterId, track }] : [];
  });
}
export const teachesNow = async (db: Reads, userId: string, now: Date): Promise<Teaches[]> => (await teachingNow(db, userId, now)).flatMap(({ role, ...place }) => (role === "INSTRUCTOR" ? [place] : []));

/** Like lockFor() in roles.ts, for what an instructor may do too. Null for someone who manages nobody. */
export async function lockManager(tx: Prisma.TransactionClient, actorId: string, userIds: string[], now = new Date()): Promise<Manager | null> {
  await lockAccounts(tx, actorId, userIds);
  return loadManager(tx, actorId, now);
}
export async function loadManager(db: Reads, userId: string, now = new Date()): Promise<Manager | null> {
  const who = await loadWho(db, userId);
  const manager = who && { ...who, teaches: await teachesNow(db, userId, now) };
  return manager && managesAnyone(manager) ? manager : null;
}

export const managesAnyone = ({ teaches, ...who }: Manager) => teaches.length > 0 || canAny(who, TRACK_FELLOWS);

/** May change the teams of this track there. */
export const managesTeams = ({ teaches, ...who }: Manager, { semesterId, track }: Pick<Teaches, "semesterId" | "track">) => can(who, fellowsOf(track)) || teaches.some((place) => place.semesterId === semesterId && place.track === track);

/** May manage a fellow with these places. An instructor needs every one of them to be where they teach, as a track's staff do. */
export function managesFellow({ teaches, ...who }: Manager, places: readonly (PlaceTracks & { cohortId: string })[], now: Date): boolean {
  if (canLookAfter(who, trackGroups(places, now))) return true;
  return places.length > 0 && places.every((place) => trackGroups([place], now).every((group) => group.some((track) => teaches.some((taught) => taught.cohortId === place.cohortId && taught.track === track))));
}

/** Why this person may not change the badges of that fellow, or null. An account that isn't there is for the caller to answer. */
export async function badgeRefusal(db: Reads, manager: Manager, userId: string, now = new Date()): Promise<string | null> {
  const person = await db.user.findUnique({ where: { id: userId }, select: { cohortMemberships: { ...fellowPlaces(now), select: { ...fellowPlaces(now).select, cohortId: true } } } });
  return !person || managesFellow(manager, person.cohortMemberships, now) ? null : OTHER_TRACK;
}
