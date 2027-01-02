// Who may open which page about teams: a team's own page is for the people on it now, and the board is for its cohort's fellows of
// that track, for the TAs and instructors who have a section there, and for CTP staff. Server only.

import type { Db } from "../auth/store";
import type { HomeworkViewer } from "../homework/access";
import { TRACK_LABELS, type TrackName } from "../permissions";
import { isStillThere, SEMESTER_NAME, semesterName, semesterNow } from "../semesters";
import { TRACKS_WITH_BADGES } from "./sets";

export type Place = { semesterId: string; track: TrackName };

/** The teams someone is on now, in a cohort they weren't dropped from. */
export const onTeam = (userId: string, now: Date) => ({ track: { in: TRACKS_WITH_BADGES }, semester: semesterNow(now), members: { some: { userId, leftAt: null } }, cohort: { memberships: { some: { userId, droppedAt: null } } } });
/** The ones of those that plan on the platform. The others, and a team without a project, have no sprints, roles or standup notes here. */
export const plansOnTeam = (userId: string, now: Date) => ({ ...onTeam(userId, now), plansHere: true, noProject: false });
/** Whether someone has a team page now. */
export const isOnTeam = async (db: Db, userId: string, now: Date) => (await db.team.count({ where: onTeam(userId, now) })) > 0;
/** Whether a team of theirs plans its sprints here now. */
export const hasSprints = async (db: Db, userId: string, now: Date) => (await db.team.count({ where: plansOnTeam(userId, now) })) > 0;

/** Where someone may look at the sprint of any team: whoever is on a team there now, and its TAs and instructors. */
export async function sprintPlaces(db: Db, viewer: HomeworkViewer, now: Date): Promise<Place[]> {
  const teaches = viewer.places.filter(({ role, dropped, track }) => role !== "FELLOW" && !dropped && (TRACKS_WITH_BADGES as readonly TrackName[]).includes(track));
  const [own, running] = await Promise.all([
    db.team.findMany({ where: onTeam(viewer.userId, now), select: { semesterId: true, track: true } }),
    teaches.length > 0 ? db.semester.findMany({ where: { ...semesterNow(now), id: { in: teaches.map(({ semesterId }) => semesterId) } }, select: { id: true } }) : [],
  ]);
  const places = [...own, ...teaches.filter(({ semesterId }) => running.some(({ id }) => id === semesterId))];
  return [...new Map(places.map(({ semesterId, track }) => [`${semesterId}.${track}`, { semesterId, track }])).values()];
}

/** One board: the teams of a track in a semester that's running. */
export type BoardPlace = Place & { /** Its part of the address. */ id: string; name: string };

/** The boards someone may open, their own first. Nobody who was dropped, and none for a mentor or a partner. */
export async function boardPlaces(db: Db, viewer: HomeworkViewer, isStaff: boolean, now: Date): Promise<BoardPlace[]> {
  const mine = viewer.places.filter(({ dropped }) => !dropped);
  if (!isStaff && mine.length === 0) return [];
  const semesters = await db.semester.findMany({ where: { ...semesterNow(now), ...(!isStaff && { id: { in: mine.map(({ semesterId }) => semesterId) } }) }, orderBy: [{ startsOn: "desc" }, { id: "asc" }], select: { id: true, ...SEMESTER_NAME } });
  const isMine = ({ semesterId, track }: Place) => mine.some((place) => place.semesterId === semesterId && place.track === track);
  return semesters
    .filter(isStillThere)
    .flatMap((semester) => TRACKS_WITH_BADGES.map((track) => ({ id: `${semester.id}.${track}`, semesterId: semester.id, track, name: `${semesterName(semester)}, ${TRACK_LABELS[track]}` })))
    .filter((place) => isStaff || isMine(place))
    .sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
}
