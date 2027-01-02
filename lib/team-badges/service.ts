// What teams finished together. Badges are written down once and stay, whoever joins or leaves later. Server only.
// Who may open what is in access.ts.

import type { Db } from "../auth/store";
import { levelLabel, LEVELS } from "../badges/badges";
import { notDroppedFrom } from "../cohorts/dropped";
import { currentWeek } from "../homework/weeks";
import type { TrackName } from "../permissions";
import { profilesToShow, type PersonToShow } from "../profiles/people-to-show";
import type { Viewer } from "../profiles/visibility";
import type { TeamFrom } from "../pitches/rules";
import { fromForFellow } from "../pitches/team-from";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { loadLinkedTeams, type LinkedGroup } from "../teams/linked-work";
import { sharedWith } from "../teams/shared-projects";
import { onTeam, type BoardPlace, type Place } from "./access";
import { classesOf } from "./classes";
import { countsFrom, finishedWeeks, loadRepoWork, milestoneWeek, workOf, type PersonsWork, type RepoWork } from "./milestones";
import { appsTogether, badgesIn, sprintOf, sprintWeeks, streakAt, streakOf, together, type AppTogether, type EarnedBadge, type Together } from "./board";
import { sprintsNow } from "./roles";
import { doneWeeks, type DoneWeek } from "./homework";
import { HOMEWORK, MILESTONE, TEAM_BADGES, type TeamBadgeSet } from "./sets";

const NO_NAME = "Someone without a name";

const PERSON = { select: { userId: true, joinedAt: true, leftAt: true, user: { select: { name: true, status: true } } }, orderBy: { user: { name: "asc" } } } as const;
const BADGES = { select: { badge: true, week: true }, orderBy: { week: "asc" } } as const;

async function teamsIn(db: Db, { semesterId, track }: Place) {
  return db.team.findMany({ where: { semesterId, track }, orderBy: { name: "asc" }, select: { id: true, name: true, noProject: true, project: true, cohortId: true, sectionId: true, repoUrl: true, repoLabels: true, semester: { select: { startsOn: true } }, members: PERSON, badges: BADGES } });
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
    return theirs && wasOn(member, theirs.due, now) ? [{ userId: member.userId, due: theirs.due, done: theirs.done }] : [];
  });
}

/** Every team of a track, with the badges they have by now. Homework counts for a week when at least two people had some, and all of them are done. A new one is written down the first time that someone looks. */
async function teamsWithBadges(db: Db, place: Place, now: Date) {
  const [teams, classes] = await Promise.all([teamsIn(db, place), classesOf(db, place)]);
  const [weeks, repos] = await Promise.all([
    doneWeeks(db, { ...place, userIds: [...new Set(teams.flatMap(({ members }) => members.map(({ userId }) => userId)))] }, now),
    loadRepoWork(db, teams, countsFrom(teams[0]?.semester, classes)),
  ]);
  const all = [...new Set([...weeks.values()].flatMap((theirs) => theirs.map(({ week }) => week)))];
  const earned = (team: TeamHere): EarnedBadge[] => {
    const homework = all.filter((week) => {
      const people = whoCounts(team, weeks, week, now);
      return people.length >= 2 && people.every(({ done }) => done);
    });
    const repo = team.members.length > 0 ? repos.get(team.id) : undefined;
    return [...homework.map((week) => ({ badge: HOMEWORK, week })), ...(repo ? finishedWeeks(repo, classes, now).map((week) => ({ badge: MILESTONE, week })) : [])];
  };
  const fresh = teams.flatMap((team) => earned(team).filter(({ badge, week }) => !team.badges.some((one) => one.badge === badge && one.week === week)).map((one) => ({ teamId: team.id, ...one })));
  // Two people can look at once.
  if (fresh.length > 0) await db.teamBadge.createMany({ data: fresh, skipDuplicates: true });
  return { weeks, repos, classes, teams: teams.map((team) => ({ ...team, badges: [...team.badges, ...fresh.filter(({ teamId }) => teamId === team.id).map(({ badge, week }) => ({ badge, week }))].sort((a, b) => a.week - b.week) })) };
}

export type Teammate = PersonToShow & { you: boolean; /** Null without homework this week. */ done: boolean | null; /** The names of their roles in this sprint. */ roles: string[] };
export type TeamProgress = { id: string; name: string; /** So it earns badges for homework only. */ noProject: boolean; /** It has a sprint page and roles here. */ plansHere: boolean; /** What it was drafted for, when whoever looks may read that. */ from?: TeamFrom; project: string; projectUrl: string | null; repoUrl: string | null; /** What marks its issues in a repo that it shares. */ repoLabels?: string[]; cohort: string; track: TrackName; week: number | null; people: Teammate[]; badges: EarnedBadge[]; streak: number; /** Its repo has the GitHub app. */ onGitHub: boolean; /** Null without the app on its repo, and after the last class. */ milestone: WeeksMilestone | null; /** The app it builds with other teams, and what could use a review there. */ app: LinkedGroup | null; /** The teams it helps, and the same. */ help: LinkedGroup[] };
export type WeeksMilestone = {
  week: number;
  due: Date;
  /** On GitHub. Null while there's no milestone for the week. */
  url: string | null;
  features: { number: number; title: string; url: string; done: boolean; /** The names of the ones on the team. */ people: string[] }[];
  unseen: boolean;
  /** What's still open of the week before. */
  behind: { week: number; url: string; features: string[] } | null;
  /** The weeks after it that have something planned, without what it is. */
  ahead: { week: number; url: string; features: number }[];
  /** In the order of the people on the team. */
  work: PersonsWork[];
};

/** What the team planned for the next class, and who does what. Only for the people on it. */
function milestoneOf({ plans, ...repo }: RepoWork, people: readonly { name: string; gitHubIds: string[] }[], classes: { week: number; startsAt: Date }[], { sprints }: TeamBadgeSet, now: Date): WeeksMilestone | null {
  const week = milestoneWeek(classes, now);
  if (week === null) return null;
  const [plan, last] = [plans.get(week), plans.get(week - 1)];
  const open = last?.features.filter(({ done }) => !done) ?? [];
  const its = sprintWeeks(sprints, Math.max(1, sprintOf(sprints, week)));
  // Only the sprint that week is in is planned. A later week that someone set on GitHub is in the Backlog of the plan.
  const lastWeek = week < sprints.first ? sprints.first - 1 : its.at(-1)!;
  return {
    week,
    due: classes.find((one) => one.week === week)!.startsAt,
    url: plan?.url ?? null,
    features: (plan?.features ?? []).map(({ assigneeIds, ...feature }) => ({ ...feature, people: people.filter(({ gitHubIds }) => gitHubIds.some((id) => assigneeIds.includes(id))).map(({ name }) => name) })),
    unseen: plan?.unseen ?? false,
    behind: last && open.length > 0 ? { week: week - 1, url: last.url, features: open.map(({ title }) => title) } : null,
    ahead: [...plans].filter(([other, { features }]) => other > week && other <= lastWeek && features.length > 0).sort(([a], [b]) => a - b).map(([other, { url, features }]) => ({ week: other, url, features: features.length })),
    work: people.map(({ gitHubIds }) => workOf({ plans, ...repo }, gitHubIds, { classes, week, sprintFrom: its[0]! })),
  };
}

/** The teams someone is on now, for them and nobody else. */
export async function loadOwnTeams(db: Db, viewer: NonNullable<Viewer>, now: Date): Promise<TeamProgress[]> {
  const { userId } = viewer;
  const mine = await db.team.findMany({ where: onTeam(userId, now), orderBy: { name: "asc" }, select: { id: true, name: true, noProject: true, plansHere: true, project: true, projectUrl: true, repoUrl: true, repoLabels: true, track: true, sectionId: true, semesterId: true, cohortId: true, semester: { select: SEMESTER_NAME }, roles: { select: { sprint: true, role: true, userId: true } } } });
  const shared = await sharedWith(db, mine.map(({ id }) => id));
  const linked = await loadLinkedTeams(db, mine, shared);
  const from = await fromForFellow(db, userId, mine.map(({ id }) => id));
  return Promise.all(
    mine.map(async ({ semesterId, cohortId, sectionId, semester, roles, ...team }) => {
      const place = { semesterId, track: team.track };
      const [{ teams, weeks, repos, classes }, sprints] = await Promise.all([teamsWithBadges(db, place, now), sprintsNow(db, { ...place, sectionId }, now)]);
      const week = currentWeek(classes, now);
      const sprint = sprints.find(({ is }) => is === "now")?.sprint;
      const { members, badges } = teams.find(({ id }) => id === team.id)!;
      const here = members.filter(({ leftAt, user }) => leftAt === null && user.status !== "CLOSED");
      const ids = here.map((member) => member.userId);
      const [open, current] = await Promise.all([profilesToShow(db, viewer, ids, now), db.user.findMany({ where: { AND: [{ id: { in: ids } }, notDroppedFrom(cohortId)] }, select: { id: true, accounts: { where: { providerId: "github" }, select: { accountId: true } } } })]);
      const on = here.filter((member) => current.some(({ id }) => id === member.userId));
      const people = on.map((member) => ({ name: member.user.name.trim() || NO_NAME, profile: null, image: null, ...open.get(member.userId), you: member.userId === userId, done: weeks.get(member.userId)?.find((one) => one.week === week)?.done ?? null, roles: TEAM_BADGES[team.track]!.roles.filter(({ id }) => team.plansHere && roles.some((one) => one.role === id && one.sprint === sprint && one.userId === member.userId)).map((role) => role.name) }));
      const repo = repos.get(team.id);
      const theirIds = on.map(({ userId: id, user }) => ({ name: user.name.trim() || NO_NAME, gitHubIds: current.find((one) => one.id === id)!.accounts.map(({ accountId }) => accountId) }));
      return { ...team, ...(from.has(team.id) && { from: from.get(team.id)! }), cohort: semesterName(semester), week, people, badges, streak: streakOf(badges, HOMEWORK, week), onGitHub: repo !== undefined, milestone: repo ? milestoneOf(repo, theirIds, sectionId ? await classesOf(db, place, sectionId) : classes, TEAM_BADGES[team.track]!, now) : null, app: linked.get(team.id)?.app ?? null, help: linked.get(team.id)?.help ?? [] };
    }),
  );
}

/** What a team could have a badge for by now: homework that's due, and a week with something planned whose class started. A badge it has for such a week counts too, also when the plan or the team changed since. */
function couldHave(team: TeamHere, { weeks, repos, classes }: Pick<Awaited<ReturnType<typeof teamsWithBadges>>, "weeks" | "repos" | "classes">, now: Date): EarnedBadge[] {
  const started = classes.filter(({ startsAt }) => startsAt <= now).map(({ week }) => week);
  const homework = started.filter((week) => {
    const people = whoCounts(team, weeks, week, now);
    return people.length >= 2 && people.every(({ due }) => due !== null && due <= now);
  });
  const plans = team.members.length > 0 ? [...(repos.get(team.id)?.plans ?? [])] : [];
  const planned = plans.filter(([week, { features, unseen }]) => features.length > 0 && !unseen && started.includes(week)).map(([week]) => week);
  /** A team that's done early has its badge before the homework is due. Then the class total would have only that team. */
  const early = ({ badge, week }: EarnedBadge) => badge === HOMEWORK && whoCounts(team, weeks, week, now).some(({ due }) => due === null || due > now);
  const could = [...homework.map((week) => ({ badge: HOMEWORK, week })), ...planned.map((week) => ({ badge: MILESTONE, week }))];
  return [...could, ...team.badges.filter((had) => started.includes(had.week) && !early(had) && !could.some((one) => one.badge === had.badge && one.week === had.week))];
}

export type BoardTeam = { id: string; name: string; /** So it earns badges for homework only. */ noProject: boolean; project: string; yours: boolean; /** Of the sprint on the page, or all of them before the first sprint. */ badges: EarnedBadge[]; /** At the end of that sprint. */ streak: number };
export type MovedUp = { name: string; image: string | null; profile: string | null; level: string; picture: string };
export type TeamBoard = { place: BoardPlace; set: TeamBadgeSet; /** The ones there are by now. */ sprints: number[]; /** The one on the page. */ sprint: number; weeks: number[]; /** It's still going on. */ running: boolean; /** For the whole class, and never which teams. */ together: Together[]; /** The same for each app that enough of its teams build. */ apps: AppTogether[]; movedUp: MovedUp[]; /** From A to Z. */ teams: BoardTeam[] };

/** Every team's badges. Whoever calls it has the place from boardPlaces(). */
export async function loadBoard(db: Db, place: BoardPlace, { userId, asked, now }: { userId: string; asked: number | null; now: Date }): Promise<TeamBoard> {
  const set = TEAM_BADGES[place.track]!;
  const found = await teamsWithBadges(db, place, now);
  const { teams: rows, classes } = found;
  const week = currentWeek(classes, now);
  const newest = Math.max(week === null ? 0 : sprintOf(set.sprints, week), ...rows.flatMap(({ badges }) => badges.map((one) => sprintOf(set.sprints, one.week))));
  const sprints = Array.from({ length: newest }, (_, at) => at + 1);
  const has = (sprint: number) => rows.some(({ badges }) => badgesIn(badges, sprintWeeks(set.sprints, sprint)).length > 0);
  // One that just started is empty, so the one before is more to look at.
  const sprint = asked !== null && sprints.includes(asked) ? asked : (sprints.filter(has).at(-1) ?? newest);
  const weeks = sprint === 0 ? [] : sprintWeeks(set.sprints, sprint);
  const counted = rows.map((team) => ({ id: team.id, badges: team.badges, could: couldHave(team, found, now) }));
  const apps = new Map<string, Set<string>>();
  for (const [id, { app }] of await sharedWith(db, rows.map((team) => team.id))) if (app) apps.set(app.name, (apps.get(app.name) ?? new Set()).add(id));
  const teams = rows.map(({ id, name, noProject, project, members, badges }): BoardTeam => ({ id, name, noProject, project, yours: members.some((member) => member.userId === userId && member.leftAt === null), badges: sprint === 0 ? badges : badgesIn(badges, weeks), streak: streakAt(badges, HOMEWORK, weeks, week) })).sort((a, b) => a.name.localeCompare(b.name));
  return { place, set, sprints, sprint, weeks, running: week !== null && weeks.includes(week), together: together(counted, set.kinds.map(({ id }) => id), weeks), apps: appsTogether([...apps].map(([name, ids]) => ({ name, teams: counted.filter(({ id }) => ids.has(id)) })), MILESTONE, weeks), movedUp: await loadMovedUp(db, rows, set, sprint, classes, now), teams };
}

/** Whose level went up since the last class of a sprint, and before the last class of the next. Only who shows that badge, has a profile that members can open, and wasn't dropped from the cohort. Without their teams, because everyone in the track reads it, and a name without one would say who has no project. */
async function loadMovedUp(db: Db, teams: readonly TeamHere[], { sprints }: TeamBadgeSet, sprint: number, classes: { week: number; startsAt: Date }[], now: Date): Promise<MovedUp[]> {
  const start = (which: number) => classes.find(({ week }) => week === sprintWeeks(sprints, which).at(-1))?.startsAt;
  const from = sprint === 0 ? undefined : start(sprint);
  // They're all teams of one semester, so of one cohort.
  const cohortId = teams[0]?.cohortId;
  if (!from || from > now || !cohortId) return [];
  const onATeam = teams.flatMap(({ members }) => members.filter(({ leftAt }) => leftAt === null).map(({ userId }) => userId));
  const until = start(sprint + 1);
  const rows = await db.badge.findMany({ where: { kind: "LEVEL", shown: true, level: { gt: 1 }, levelAt: { gte: from, ...(until && { lt: until }) }, userId: { in: onATeam }, user: { status: "ACTIVE", ...notDroppedFrom(cohortId) } }, orderBy: { user: { name: "asc" } }, select: { userId: true, level: true, user: { select: { name: true } } } });
  // What any member may see, also when it's staff who looks: the page can be on the screen in class.
  const open = await profilesToShow(db, { userId: "", roles: ["FELLOW"], dropped: false }, rows.map(({ userId }) => userId), now);
  return rows.flatMap(({ userId, level, user }) => {
    const [profile, is] = [open.get(userId), LEVELS.find((one) => one === level)];
    return profile && is ? [{ name: user.name.trim() || NO_NAME, ...profile, level: levelLabel(is), picture: `/badges/${levelLabel(is).toLowerCase()}.webp` }] : [];
  });
}
