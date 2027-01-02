// Who does what on each team of a section, for its track's TAs, instructors and staff. Teams go from A to Z, and nobody is ranked.
// Server only.

import type { Db } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import { canReadSection, type HomeworkViewer } from "../homework/access";
import { can, fellowsOf, isOnStaff } from "../permissions";
import type { Standup } from "../standup/notes";
import { standupIsOpen, standupsOf } from "../standup/service";
import type { Role } from "../roles";
import { boardPlaces, type BoardPlace, type Place } from "./access";
import { sprintOf, sprintWeeks } from "./board";
import { classesOf } from "./classes";
import { doneWeeks } from "./homework";
import { countsFrom, isFinished, loadRepoWork, milestoneWeek, workOf, type PersonsWork } from "./milestones";
import { TEAM_BADGES } from "./sets";

const NO_NAME = "Someone without a name";

/** The boards where someone may also see who does what: the ones they teach, and for CTP staff the tracks whose fellows they look after. Never as a fellow. */
export async function workPlaces(db: Db, viewer: HomeworkViewer, who: Parameters<typeof can>[0] & { roles: readonly Role[] }, now: Date): Promise<BoardPlace[]> {
  const places = await boardPlaces(db, viewer, isOnStaff(who), now);
  return places.filter((place) => mayOpenWork(viewer, who, place));
}
/** The same question for one board that someone may open. */
export const mayOpenWork = (viewer: HomeworkViewer, who: Parameters<typeof can>[0], place: Place) => canReadSection(viewer, place) || can(who, fellowsOf(place.track));

export type WorkRow = { name: string; roles: string[]; /** Null when nothing says which GitHub account is theirs. */ work: PersonsWork | null; /** Whether they're done with that week's homework. Null without any, or for someone who may not read it. */ homework: boolean | null; /** What they said at the team's standup. */ standup: Standup };
export type WorkTeam = { id: string; name: string; noProject: boolean; /** It has a plan here to open. */ plansHere: boolean; project: string; hasRepo: boolean; /** Null without the app on its repo. */ plan: { done: number; all: number; finished: boolean } | null; /** The week of the standup below: this week's, or the one before until an hour before its class. Null before the first. */ standup: number | null; people: WorkRow[] };
export type TeamWork = { place: BoardPlace; sections: { id: string; name: string }[]; section: string | null; /** The weeks to look at, the one that's on now first. */ weeks: number[]; week: number | null; /** The week whose homework is due by this week's class. Null without one, or for someone who may not read the section's homework. */ homework: number | null; teams: WorkTeam[] };

/** Whoever calls it has the place from workPlaces(). */
export async function loadTeamWork(db: Db, place: BoardPlace, { viewer, section: asked, week: askedWeek, now }: { viewer: HomeworkViewer; section: string | null; week: number | null; now: Date }): Promise<TeamWork> {
  const { semesterId, track } = place;
  const { sprints, roles } = TEAM_BADGES[track]!;
  const sections = await db.section.findMany({ where: { semesterId, track }, orderBy: { slug: "asc" }, select: { id: true, name: true } });
  const own = viewer.places.find((one) => one.role !== "FELLOW" && one.semesterId === semesterId && one.track === track)?.sectionId;
  const section = (sections.find(({ id }) => id === asked) ?? sections.find(({ id }) => id === own) ?? sections[0])?.id ?? null;
  const classes = await classesOf(db, place, section);
  const current = milestoneWeek(classes, now) ?? classes.at(-1)?.week ?? null;
  const weeks = classes.map((one) => one.week).filter((week) => current !== null && week <= current).reverse();
  const week = weeks.find((one) => one === askedWeek) ?? current;
  const homework = canReadSection(viewer, place) ? (classes.filter((one) => week !== null && one.week < week).at(-1)?.week ?? null) : null;
  const classTime = classes.find((one) => one.week === week)?.startsAt;
  const teams = await db.team.findMany({
    where: { semesterId, track, OR: [{ sectionId: section }, { sectionId: null }] },
    orderBy: { name: "asc" },
    select: { id: true, sectionId: true, name: true, noProject: true, plansHere: true, project: true, repoUrl: true, repoLabels: true, cohortId: true, semester: { select: { startsOn: true } }, roles: { select: { sprint: true, role: true, userId: true } }, members: { where: { leftAt: null, user: { status: "ACTIVE" } }, orderBy: { user: { name: "asc" } }, select: { userId: true, user: { select: { name: true, accounts: { where: { providerId: "github" }, select: { accountId: true } } } } } } },
  });
  const ids = [...new Set(teams.flatMap(({ members }) => members.map(({ userId }) => userId)))];
  const cohortId = teams[0]?.cohortId;
  const stoodUpIn = (of: typeof classes) => of.filter((one) => week !== null && one.week <= week && standupIsOpen(one, now)).at(-1)?.week ?? null;
  // A team without a section goes by the track's classes, like where it writes its notes.
  const [bySection, byTrack] = [stoodUpIn(classes), teams.some(({ sectionId }) => sectionId === null) ? stoodUpIn(await classesOf(db, place)) : null];
  const [ours, tracks] = [teams.filter(({ sectionId }) => sectionId !== null).map(({ id }) => id), teams.filter(({ sectionId }) => sectionId === null).map(({ id }) => id)];
  const [repos, done, here, ourStandup, trackStandup] = await Promise.all([
    loadRepoWork(db, teams, countsFrom(teams[0]?.semester, classes)),
    homework !== null ? doneWeeks(db, { semesterId, track, userIds: ids }, now) : new Map<string, never[]>(),
    cohortId ? db.user.findMany({ where: { AND: [{ id: { in: ids } }, notDroppedFrom(cohortId)] }, select: { id: true } }) : [],
    standupsOf(db, ours, bySection ?? 0),
    standupsOf(db, tracks, byTrack ?? 0),
  ]);
  const sprint = week === null ? 0 : sprintOf(sprints, week);
  const sprintFrom = sprintWeeks(sprints, Math.max(1, sprint))[0]!;
  return {
    place,
    sections,
    section,
    weeks,
    week,
    homework,
    teams: teams.map(({ id, sectionId, name, noProject, plansHere, project, repoUrl, members, roles: picks }) => {
      const repo = repos.get(id);
      const plan = week === null ? undefined : repo?.plans.get(week);
      return {
        id,
        name,
        noProject,
        plansHere,
        project,
        hasRepo: repoUrl !== null,
        plan: repo ? { done: plan?.features.filter((feature) => feature.done).length ?? 0, all: plan?.features.length ?? 0, finished: isFinished(plan) } : null,
        standup: noProject || !plansHere ? null : sectionId === null ? byTrack : bySection,
        people: members
          .filter(({ userId }) => here.some((one) => one.id === userId))
          .map(({ userId, user }) => ({
            name: user.name.trim() || NO_NAME,
            roles: noProject || !plansHere ? [] : roles.filter((role) => picks.some((pick) => pick.userId === userId && pick.sprint === sprint && pick.role === role.id)).map((role) => role.name),
            work: repo && week !== null && user.accounts.length > 0 ? workOf(repo, user.accounts.map(({ accountId }) => accountId), { classes, week, sprintFrom, ...(classTime && classTime <= now && { until: classTime }) }) : null,
            homework: done.get(userId)?.find((one) => one.week === homework)?.done ?? null,
            standup: (sectionId === null ? trackStandup : ourStandup)(id, userId),
          })),
      };
    }),
  };
}
