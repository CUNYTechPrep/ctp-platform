// What teams finished together. Badges are written down once and stay, whoever joins or leaves later. Server only.
// Who may open what is in access.ts.

import type { Db } from "../auth/store";
import { levelLabel, LEVELS } from "../badges/badges";
import { notDroppedFrom } from "../cohorts/dropped";
import { currentWeek } from "../homework/weeks";
import type { TrackName } from "../permissions";
import { profilesToShow, type PersonToShow } from "../profiles/people-to-show";
import type { Viewer } from "../profiles/visibility";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { onTeam, type BoardPlace, type Place } from "./access";
import { sprintOf, sprintWeeks, streakOf, topTeams, type EarnedBadge, type Placed } from "./board";
import { doneWeeks, type DoneWeek } from "./homework";
import { HOMEWORK, TEAM_BADGES, type TeamBadgeSet } from "./sets";

const NO_NAME = "Someone without a name";

const PERSON = { select: { userId: true, joinedAt: true, leftAt: true, user: { select: { name: true, status: true } } }, orderBy: { user: { name: "asc" } } } as const;
const BADGES = { select: { badge: true, week: true }, orderBy: { week: "asc" } } as const;

async function teamsIn(db: Db, { semesterId, track }: Place) {
  return db.team.findMany({ where: { semesterId, track }, orderBy: { name: "asc" }, select: { id: true, name: true, project: true, cohortId: true, members: PERSON, badges: BADGES } });
}
type TeamHere = Awaited<ReturnType<typeof teamsIn>>[number];

/** Whether someone was on the team for that week: until it was due, or until now. */
const wasOn = ({ joinedAt, leftAt }: { joinedAt: Date; leftAt: Date | null }, due: Date | null, now: Date) => {
  const end = due && due < now ? due : now;
  return joinedAt <= end && (leftAt === null || leftAt > end);
};

/** The people who count for a team's homework in a week. Nobody without homework that week. */
function whoCounts({ members }: TeamHere, weeks: ReadonlyMap<string, DoneWeek[]>, week: number, now: Date) {
  return members.flatMap((member) => {
    const theirs = member.user.status === "ACTIVE" ? weeks.get(member.userId)?.find((one) => one.week === week) : undefined;
    return theirs && wasOn(member, theirs.due, now) ? [{ userId: member.userId, done: theirs.done }] : [];
  });
}

/** Every team of a track, with the homework badges they have by now: for a week when at least two people had homework, and all of them are done. A new one is written down the first time that someone looks. */
async function teamsWithBadges(db: Db, place: Place, now: Date) {
  const teams = await teamsIn(db, place);
  const weeks = await doneWeeks(db, { ...place, userIds: [...new Set(teams.flatMap(({ members }) => members.map(({ userId }) => userId)))] }, now);
  const all = [...new Set([...weeks.values()].flatMap((theirs) => theirs.map(({ week }) => week)))];
  const fresh = teams.flatMap((team) =>
    all.flatMap((week) => {
      if (team.badges.some((one) => one.badge === HOMEWORK && one.week === week)) return [];
      const people = whoCounts(team, weeks, week, now);
      return people.length >= 2 && people.every(({ done }) => done) ? [{ teamId: team.id, badge: HOMEWORK, week }] : [];
    }),
  );
  // Two people can look at once.
  if (fresh.length > 0) await db.teamBadge.createMany({ data: fresh, skipDuplicates: true });
  return { weeks, teams: teams.map((team) => ({ ...team, badges: [...team.badges, ...fresh.filter(({ teamId }) => teamId === team.id).map(({ badge, week }) => ({ badge, week }))].sort((a, b) => a.week - b.week) })) };
}

/** The classes of a track, the first section's when there are more. */
export async function classesOf(db: Db, { semesterId, track }: Place) {
  const rows = await db.classSession.findMany({ where: { section: { semesterId, track } }, orderBy: { startsAt: "asc" }, select: { week: true, startsAt: true } });
  return rows.filter(({ week }, at) => rows.findIndex((row) => row.week === week) === at).sort((a, b) => a.week - b.week);
}

export type Teammate = PersonToShow & { you: boolean; /** Null without homework this week. */ done: boolean | null };
export type TeamProgress = { id: string; name: string; project: string; projectUrl: string | null; repoUrl: string | null; cohort: string; track: TrackName; week: number | null; people: Teammate[]; badges: EarnedBadge[]; streak: number };

/** The teams someone is on now, for them and nobody else. */
export async function loadOwnTeams(db: Db, viewer: NonNullable<Viewer>, now: Date): Promise<TeamProgress[]> {
  const { userId } = viewer;
  const mine = await db.team.findMany({ where: onTeam(userId, now), orderBy: { name: "asc" }, select: { id: true, name: true, project: true, projectUrl: true, repoUrl: true, track: true, semesterId: true, cohortId: true, semester: { select: SEMESTER_NAME } } });
  return Promise.all(
    mine.map(async ({ semesterId, cohortId, semester, ...team }) => {
      const place = { semesterId, track: team.track };
      const [{ teams, weeks }, classes] = await Promise.all([teamsWithBadges(db, place, now), classesOf(db, place)]);
      const week = currentWeek(classes, now);
      const { members, badges } = teams.find(({ id }) => id === team.id)!;
      const here = members.filter(({ leftAt, user }) => leftAt === null && user.status !== "CLOSED");
      const ids = here.map((member) => member.userId);
      const [open, current] = await Promise.all([profilesToShow(db, viewer, ids, now), db.user.findMany({ where: { AND: [{ id: { in: ids } }, notDroppedFrom(cohortId)] }, select: { id: true } })]);
      const people = here
        .filter((member) => current.some(({ id }) => id === member.userId))
        .map((member) => ({ name: member.user.name.trim() || NO_NAME, profile: null, image: null, ...open.get(member.userId), you: member.userId === userId, done: weeks.get(member.userId)?.find((one) => one.week === week)?.done ?? null }));
      return { ...team, cohort: semesterName(semester), week, people, badges, streak: streakOf(badges, HOMEWORK, week) };
    }),
  );
}

export type BoardTeam = { id: string; name: string; project: string; yours: boolean; badges: EarnedBadge[]; streak: number };
export type MovedUp = { name: string; image: string | null; profile: string | null; level: string; picture: string; team: string | null };
export type TeamBoard = { place: BoardPlace; set: TeamBadgeSet; /** The ones there are by now. */ sprints: number[]; /** The one on the page. */ sprint: number; weeks: number[]; /** It's still going on. */ running: boolean; top: Placed<BoardTeam>[]; movedUp: MovedUp[]; teams: BoardTeam[] };

/** Every team's badges. Whoever calls it has the place from boardPlaces(). */
export async function loadBoard(db: Db, place: BoardPlace, { userId, asked, now }: { userId: string; asked: number | null; now: Date }): Promise<TeamBoard> {
  const set = TEAM_BADGES[place.track]!;
  const [{ teams: rows }, classes] = await Promise.all([teamsWithBadges(db, place, now), classesOf(db, place)]);
  const week = currentWeek(classes, now);
  const teams = rows.map(({ id, name, project, members, badges }): BoardTeam => ({ id, name, project, yours: members.some((member) => member.userId === userId && member.leftAt === null), badges, streak: streakOf(badges, HOMEWORK, week) }));
  const newest = Math.max(week === null ? 0 : sprintOf(set.sprints, week), ...teams.flatMap(({ badges }) => badges.map((one) => sprintOf(set.sprints, one.week))));
  const sprints = Array.from({ length: newest }, (_, at) => at + 1);
  const has = (sprint: number) => topTeams(teams, sprintWeeks(set.sprints, sprint)).length > 0;
  // One that just started is empty, so the one before is more to look at.
  const sprint = asked !== null && sprints.includes(asked) ? asked : (sprints.filter(has).at(-1) ?? newest);
  const weeks = sprint === 0 ? [] : sprintWeeks(set.sprints, sprint);
  return { place, set, sprints, sprint, weeks, running: week !== null && weeks.includes(week), top: topTeams(teams, weeks), movedUp: await loadMovedUp(db, rows, set, sprint, classes, now), teams };
}

/** Whose level went up since the last class of a sprint, and before the last class of the next. Only who shows that badge, has a profile that members can open, and wasn't dropped from the cohort. */
async function loadMovedUp(db: Db, teams: readonly TeamHere[], { sprints }: TeamBadgeSet, sprint: number, classes: { week: number; startsAt: Date }[], now: Date): Promise<MovedUp[]> {
  const start = (which: number) => classes.find(({ week }) => week === sprintWeeks(sprints, which).at(-1))?.startsAt;
  const from = sprint === 0 ? undefined : start(sprint);
  // They're all teams of one semester, so of one cohort.
  const cohortId = teams[0]?.cohortId;
  if (!from || from > now || !cohortId) return [];
  const teamOf = new Map(teams.flatMap(({ name, members }) => members.filter(({ leftAt }) => leftAt === null).map(({ userId }) => [userId, name] as const)));
  const until = start(sprint + 1);
  const rows = await db.badge.findMany({ where: { kind: "LEVEL", shown: true, level: { gt: 1 }, levelAt: { gte: from, ...(until && { lt: until }) }, userId: { in: [...teamOf.keys()] }, user: { status: "ACTIVE", ...notDroppedFrom(cohortId) } }, orderBy: { user: { name: "asc" } }, select: { userId: true, level: true, user: { select: { name: true } } } });
  // What any member may see, also when it's staff who looks: the page can be on a projector.
  const open = await profilesToShow(db, { userId: "", roles: ["FELLOW"], dropped: false }, rows.map(({ userId }) => userId), now);
  return rows.flatMap(({ userId, level, user }) => {
    const [profile, is] = [open.get(userId), LEVELS.find((one) => one === level)];
    return profile && is ? [{ name: user.name.trim() || NO_NAME, ...profile, level: levelLabel(is), picture: `/badges/${levelLabel(is).toLowerCase()}.webp`, team: teamOf.get(userId) ?? null }] : [];
  });
}
