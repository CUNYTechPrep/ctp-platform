// The page with a team's plan. The people on the team open their own, and the TAs, instructors and staff who may see who's doing what open it
// for the teams of their track. Server only.

import type { Db } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import { NO_NAME } from "../profiles/name";
import { SEMESTER_NAME, semesterName } from "../semesters";
import type { Standup } from "../standup/notes";
import { loadTeamStandups, standupsOf, type TeamStandup } from "../standup/service";
import { onProjectTeam, type Place } from "../team-badges/access";
import { classesOf } from "../team-badges/classes";
import { countsFrom, loadRepoWork } from "../team-badges/milestones";
import { planOf, weekToOpen, weekWork, type Plan, type WeekWork } from "./plan";

export type TeamPlan = { id: string; name: string; cohort: string; repo: boolean; /** Null without the app on its repo. */ plan: Plan | null; /** The weeks to look at, the newest first. */ weeks: number[]; week: number | null; work: WeekWork | null };
/** What a team's own people see: their standup too, to write in. */
export type OwnPlan = TeamPlan & { /** Null while that week's can't be written yet. */ standup: TeamStandup | null };
/** What a teacher or staff sees: the notes, to read. */
export type PlanToRead = TeamPlan & { people: { name: string; standup: Standup }[]; /** That week's class has started. */ stoodUp: boolean };

const TEAM = { id: true, name: true, track: true, semesterId: true, sectionId: true, cohortId: true, repoUrl: true, repoLabels: true, semester: { select: { startsOn: true, ...SEMESTER_NAME } } } as const;
const teamsFor = (db: Db, where: object) => db.team.findMany({ where, orderBy: { name: "asc" }, select: TEAM });

async function toPlan(db: Db, team: Awaited<ReturnType<typeof teamsFor>>[number], asked: number | null, now: Date): Promise<TeamPlan> {
  const classes = await classesOf(db, team, team.sectionId);
  const repo = (await loadRepoWork(db, [team], countsFrom(team.semester, classes))).get(team.id);
  const current = classes.find(({ startsAt }) => startsAt > now)?.week ?? classes.at(-1)?.week ?? null;
  const weeks = classes.flatMap(({ week }) => (current !== null && week <= current ? [week] : [])).reverse();
  const week = weeks.find((one) => one === asked) ?? weekToOpen(classes, now);
  return { id: team.id, name: team.name, cohort: semesterName(team.semester), repo: team.repoUrl !== null, plan: repo ? planOf(repo, classes, now) : null, weeks, week, work: repo && week !== null ? weekWork(repo, classes, week) : null };
}

/** The plan of every team with a project that someone is on now. */
export async function loadOwnPlans(db: Db, userId: string, asked: number | null, now: Date): Promise<OwnPlan[]> {
  const plans = await Promise.all((await teamsFor(db, onProjectTeam(userId, now))).map((team) => toPlan(db, team, asked, now)));
  const standups = new Map<number, TeamStandup[]>();
  for (const { week } of plans) if (week !== null && !standups.has(week)) standups.set(week, await loadTeamStandups(db, userId, week, now));
  return plans.map((plan) => ({ ...plan, standup: (plan.week !== null && standups.get(plan.week)?.find(({ id, week }) => id === plan.id && week === plan.week)) || null }));
}

/** One team, for someone who may see who's doing what in these places (workPlaces). Null for any other team, and for one without a project. */
export async function loadPlanToRead(db: Db, places: readonly Place[], teamId: string, asked: number | null, now: Date): Promise<PlanToRead | null> {
  if (places.length === 0) return null;
  const [team] = await teamsFor(db, { id: teamId, noProject: false, OR: places.map(({ semesterId, track }) => ({ semesterId, track })) });
  if (!team) return null;
  const plan = await toPlan(db, team, asked, now);
  const [members, notes, classes] = await Promise.all([
    db.teamMember.findMany({ where: { teamId, leftAt: null, user: { AND: [{ status: "ACTIVE" }, notDroppedFrom(team.cohortId)] } }, orderBy: { user: { name: "asc" } }, select: { userId: true, user: { select: { name: true } } } }),
    standupsOf(db, [teamId], plan.week ?? 0),
    classesOf(db, team, team.sectionId),
  ]);
  return { ...plan, stoodUp: classes.some(({ week, startsAt }) => week === plan.week && startsAt <= now), people: members.map(({ userId, user }) => ({ name: user.name.trim() || NO_NAME, standup: notes(teamId, userId) })) };
}
