// A fellow's own advancement page: what whoever decides about their level sees, minus what isn't theirs to read.

import type { Db } from "../auth/store";
import type { OwnClass } from "../attendance/marks";
import { loadOwnClasses } from "../attendance/service";
import { fellowPlace, type HomeworkPlace, type HomeworkViewer } from "../homework/access";
import { loadWeeks } from "../homework/fellow";
import { loadOwnSemesters, type EntrySemester } from "./advocacy";
import { loadStandups, type SprintStandups } from "../standup/service";
import { badgesFrom, LEVELS, type Level } from "./badges";
import { kudosBySprint, type SprintKudos } from "./evidence";
import { usesLadder } from "./ladder";
import type { PromotionNote } from "./promotion-note";
import { loadNotes } from "./promotion-notes";
import { onTeam } from "../team-badges/access";
import { loadRoleResults, type RoleResult } from "../team-badges/role-badges";
import { waitingFor, type Waiting } from "./waiting";
import { toWeekCounts, type WeekCount } from "./weeks";

/** Without what whoever decides said about it. */
export type OwnRoleResult = Omit<RoleResult, "declined">;
export type OwnAdvancement = { /** The roles they had on their team, in the sprints that are over. */ roles: OwnRoleResult[]; /** Their team picks roles. False when every team they're on now has its own ways. */ hasRoles: boolean; /** Null for someone who isn't in a section now. */ section: string | null; level: Level; /** Whether their track has the ladder. */ ladder: boolean; weeks: WeekCount[]; /** Their section's classes, also the ones to come. */ classes: OwnClass[]; /** Whether they gave one kudos each sprint. */ gave: SprintKudos[]; semesters: EntrySemester[]; /** The entry to write now, if there is one. */ entry: string | null; /** What their instructor wrote after each sprint. */ notes: PromotionNote[]; /** What they said at their team's standups. */ standups: SprintStandups[] };

export async function loadOwnAdvancement(db: Db, { viewer, userId, now }: { viewer: HomeworkViewer; userId: string; now: Date }): Promise<OwnAdvancement> {
  const place = fellowPlace(viewer);
  const [person, homework, classes] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { profile: { select: { publicId: true } }, badges: { select: { kind: true, level: true } } } }),
    place ? loadWeeks(db, place, userId, now) : [],
    place ? loadOwnClasses(db, userId, place) : [],
  ]);
  const semesters = await loadOwnSemesters(db, { id: userId, publicId: person.profile?.publicId ?? "", dropped: viewer.droppedOut === true }, now);
  const semesterIds = [...new Set(semesters.map(({ semesterId }) => semesterId))];
  const open = homework.filter(({ due }) => due === null || due > now).flatMap(({ week, items }) => items.filter(({ kind, progress }) => kind === "ENTRY" && (progress === "started" || progress === "not-started")).map(({ slug }) => `/homework/week/${week}/${slug}`));
  const here = semesters.filter(({ semesterId }) => semesterId === place?.semesterId);
  const weeks = toWeekCounts(homework, here.flatMap(({ thanks }) => thanks), now);
  const [roles, teams] = await Promise.all([loadRoleResults(db, { userId, team: { semesterId: { in: semesterIds } } }, now), db.team.findMany({ where: onTeam(userId, now), select: { plansHere: true, noProject: true } })]);
  return {
    roles: roles.map(({ declined: _declined, ...result }) => result),
    hasRoles: teams.length === 0 || teams.some(({ plansHere, noProject }) => plansHere && !noProject),
    section: place?.sectionName ?? null,
    level: badgesFrom(person.badges).level,
    ladder: usesLadder(place?.track),
    weeks,
    classes,
    gave: place ? kudosBySprint(place.track, weeks, here.flatMap(({ entries }) => entries), now) : [],
    semesters,
    entry: open[0] ?? null,
    notes: await loadNotes(db, userId, semesterIds),
    standups: await loadStandups(db, userId, semesterIds, undefined, now),
  };
}

/** What stands in the way of a fellow's next level, for the page of their weekly entry. Without a level to move up to, only their classes. */
export async function loadWaiting(db: Db, { place, userId, now }: { place: HomeworkPlace; userId: string; now: Date }): Promise<Waiting> {
  const [badges, weeks, classes] = await Promise.all([db.badge.findMany({ where: { userId }, select: { kind: true, level: true } }), loadWeeks(db, place, userId, now), loadOwnClasses(db, userId, place)]);
  const waiting = waitingFor({ track: place.track, weeks, classes, now });
  return badgesFrom(badges).level >= LEVELS.at(-1)! ? { ...waiting, ladder: false, missing: [], late: [] } : waiting;
}
