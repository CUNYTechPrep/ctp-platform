// The badge for a role on a team. For whoever the team picked for a sprint, the platform counts whether what the role holds was held
// (role-checks.ts). It gives nobody a badge: staff and instructors do, on the fellow's page under Badges (role-decision.ts). Server only.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { ROLE_BADGES, roleBadgeLabel, type RoleBadgeKind } from "../badges/badges";
import { repoOf } from "../github/store";
import type { TrackName } from "../permissions";
import { plansOnTeam } from "./access";
import { sprintWeeks } from "./board";
import { countsFrom, loadRepoWork, type RepoTeam } from "./milestones";
import { GOOD_WEEK, notCounted, roleOutcome, roleProgress, SHARED_CODE, type RoleCheck, type RoleProgress, type SprintDates } from "./role-checks";
import { roleHelper, type HelperRepo, type RoleHelper } from "./role-helpers";
import { loadTeamRoles, type RoleSprint } from "./roles";
import { classesOf } from "./classes";
import { TEAM_BADGES, type TeamBadgeSet } from "./sets";

type Classes = SprintDates["classes"];
/** What a helper looks back at while no sprint is on. */
const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;
const GITHUB = { where: { providerId: "github" }, select: { accountId: true } } as const;
const A_PARTNER = { select: { userId: true }, take: 1 } as const;

/** Without a class in its last week, the next one ends it, like in sprintsNow(). Null while the calendar has neither. */
export function sprintDates(sprints: TeamBadgeSet["sprints"], sprint: number, classes: Classes): SprintDates | null {
  const weeks = sprintWeeks(sprints, sprint);
  const until = classes.find(({ week }) => week >= weeks.at(-1)!)?.startsAt;
  return until ? { weeks, from: classes.filter(({ week }) => week < weeks[0]!).at(-1)?.startsAt ?? new Date(until.getTime() - weeks.length * 7 * 24 * 60 * 60 * 1000), until, classes } : null;
}

/** By the day, because a class can move behind the one of the week after. */
const nextClass = (classes: Classes, now: Date) => classes.map(({ startsAt }) => startsAt).filter((at) => at > now).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

/** What the checks read of each team's repo. A team without the app on its repo isn't in it. */
async function loadRoleRepos(db: Db, teams: readonly RepoTeam[], since: Date): Promise<Map<string, HelperRepo>> {
  const work = await loadRepoWork(db, teams, since);
  const linked = teams.filter(({ id }) => work.has(id));
  if (linked.length === 0) return new Map();
  const names = [...new Set(linked.map(({ repoUrl }) => repoOf(repoUrl!)))];
  const repos = await db.gitHubRepo.findMany({ where: { fullName: { in: names } }, select: { fullName: true, builds: { where: { endedAt: { gte: since } }, select: { id: true, workflow: true, name: true, sha: true, passed: true, scan: true, endedAt: true } }, alerts: { select: { kind: true, openedAt: true, closedAt: true } }, reviews: { where: { submittedAt: { gte: since } }, select: { pull: true, reviewerId: true, approved: true, submittedAt: true } }, issues: { where: { pull: true }, select: { number: true, title: true, draft: true, labels: true, mergeSha: true, closedAt: true, authorId: true, reverts: true } } } });
  return new Map(
    linked.flatMap(({ id, repoUrl, repoLabels }) => {
      const repo = repos.find(({ fullName }) => fullName === repoOf(repoUrl!));
      if (!repo) return [];
      const isOwn = (labels: string[]) => labels.some((label) => repoLabels.includes(label));
      const ownCommits = new Set(repo.issues.flatMap(({ labels, mergeSha }) => (mergeSha && isOwn(labels) ? [mergeSha] : [])));
      const pulls = repo.issues.map(({ number, title, draft, labels, mergeSha, closedAt, authorId, reverts }) => ({ number, title, draft, sharedCode: labels.includes(SHARED_CODE), own: isOwn(labels), authorId, mergedAt: mergeSha ? closedAt : null, isOpen: closedAt === null, reverts }));
      return [[id, { plans: work.get(id)!.plans, url: `https://github.com/${repo.fullName}`, builds: repo.builds, alerts: repo.alerts, shared: repoLabels.length > 0, ownCommits, pulls, reviews: repo.reviews }] as const];
    }),
  );
}

const isRoleBadge = (role: string): role is RoleBadgeKind => ROLE_BADGES.some((one) => one === role);

const PICKED_LATE = "Your team picked you after the sprint's last class, so this one isn't counted.";
/** Why the platform doesn't count a role for this team. Null when it does. */
const whyNot = (role: RoleBadgeKind, { repoUrl, repoLabels, partners }: Pick<RepoTeam, "repoUrl" | "repoLabels"> & { partners: readonly unknown[] }, hasApp: boolean): string | null =>
  partners.length > 0
    ? "The platform doesn't count this for a team with an EPL partner, because it keeps nothing about a partner's repo. CTP staff can still give the badge."
    : !repoUrl ? "The platform can't count this yet, because your team doesn't have a repo on the platform yet." : (notCounted(role, repoLabels.length > 0) ?? (hasApp ? null : "The platform can't count this yet, because your repo doesn't have CTP's GitHub app."));

/** The team picked them before the sprint's last class. An empty role can be filled later too, and that only says who it was. */
const inTime = (pickedAt: Date, dates: SprintDates | null) => dates !== null && pickedAt < dates.until;

export type RoleResult = {
  userId: string;
  teamId: string;
  team: string;
  semesterId: string;
  track: TrackName;
  sprint: number;
  weeks: number[];
  role: RoleBadgeKind;
  /** "waiting": one more class counts, in the next sprint. */
  is: "met" | "waiting" | "not met" | "not counted" | "on now";
  /** How it's going, while the sprint is on. */
  going: string | null;
  /** Why it isn't counted. */
  why: string | null;
  checks: RoleCheck[];
  /** Someone gave them the badge for this sprint. */
  given: boolean;
  /** Someone decided that this sprint doesn't give it. Never for the fellow's own page. */
  declined: boolean;
  /** They have this badge now, from whichever sprint. */
  has: boolean;
};

/** What the platform counted for each role that somebody had in a sprint that's over, the newest sprint first. `alsoNow` is for the fellow's own page, with the sprint that's on. */
export async function loadRoleResults(db: Db, where: Prisma.TeamRoleWhereInput, now: Date, { alsoNow = false } = {}): Promise<RoleResult[]> {
  const picks = await db.teamRole.findMany({
    where,
    select: {
      sprint: true, role: true, userId: true, pickedAt: true, earnedAt: true, declinedAt: true,
      user: { select: { accounts: GITHUB, badges: { select: { kind: true } } } },
      team: { select: { id: true, name: true, repoUrl: true, repoLabels: true, partners: A_PARTNER, plansHere: true, noProject: true, track: true, semesterId: true, sectionId: true, semester: { select: { startsOn: true } } } },
    },
  });
  const teams = [...new Map(picks.flatMap(({ team }) => (team ? [[team.id, team] as const] : []))).values()].filter(({ track }) => TEAM_BADGES[track]);
  // Each section has classes on days of its own, and each semester starts on its own.
  const placeOf = ({ semesterId, track }: (typeof teams)[number]) => `${semesterId} ${track}`;
  const found = await Promise.all(
    [...new Set(teams.map(placeOf))].map(async (place) => {
      const here = teams.filter((team) => placeOf(team) === place);
      const calendars = new Map(await Promise.all([...new Set(here.map(({ sectionId }) => sectionId))].map(async (id) => [id, await classesOf(db, here[0]!, id)] as const)));
      const repos = await loadRoleRepos(db, here, countsFrom(here[0]!.semester, [...calendars.values()].flat()));
      return picks.flatMap(({ team, sprint, role, userId, user, pickedAt, earnedAt, declinedAt }): RoleResult[] => {
        // A team that stopped planning here, or has no project now, has nothing to decide about. A badge that was given stays.
        if (team && (!team.plansHere || team.noProject) && earnedAt === null) return [];
        if (!team || !user || !isRoleBadge(role) || !here.some(({ id }) => id === team.id)) return [];
        const dates = sprintDates(TEAM_BADGES[team.track]!.sprints, sprint, calendars.get(team.sectionId)!);
        const running = dates !== null && dates.until > now;
        if (!dates || (running && !(alsoNow && dates.from <= now))) return [];
        const repo = repos.get(team.id);
        const why = !inTime(pickedAt, dates) ? PICKED_LATE : whyNot(role, team, repo !== undefined);
        const progress = why === null && repo ? roleProgress(role, repo, dates, now, { gitHubIds: user.accounts.map(({ accountId }) => accountId), pickedAt }) : null;
        const is = progress === null ? "not counted" : running ? "on now" : roleOutcome(progress);
        return [{ userId, teamId: team.id, team: team.name, semesterId: team.semesterId, track: team.track, sprint, weeks: dates.weeks, role, is, going: running && progress ? GOOD_WEEK[progress.good] : null, why, checks: progress?.checks ?? [], given: earnedAt !== null, declined: declinedAt !== null, has: user.badges.some(({ kind }) => kind === role) }];
      });
    }),
  );
  return found.flat().sort((a, b) => b.sprint - a.sprint || ROLE_BADGES.indexOf(a.role) - ROLE_BADGES.indexOf(b.role));
}

/** They met what it asks for, and nobody decided about it yet. */
export const toDecide = ({ is, given, declined, has }: RoleResult) => is === "met" && !given && !declined && !has;

export type RolePage = {
  role: RoleBadgeKind;
  name: string;
  /** They have the badge, from whichever sprint. */
  has: boolean;
  teams: { id: string; name: string; sprint: Pick<RoleSprint, "sprint" | "weeks" | "is">; /** Who has the role in it. */ holder: string | null; /** Whoever looks has it. */ yours: boolean; /** Why it can't be counted for this team now. */ not: string | null; /** Only for the one who has the role. */ progress: RoleProgress | null; /** What helps with the role, for the whole team. Without the app on its repo, only the TPM's links. */ helper: RoleHelper | null; /** Their sprints before this one. */ before: Pick<RoleResult, "sprint" | "is" | "given">[] }[];
};

/** One role badge, for someone on a team: the sprint that's on now, or else the last one. The team sees what helps with the role, and only they see how their own is going. */
export async function loadRolePage(db: Db, userId: string, role: RoleBadgeKind, now: Date): Promise<RolePage> {
  const mine = await db.team.findMany({ where: plansOnTeam(userId, now), select: { id: true, name: true, repoUrl: true, repoLabels: true, partners: A_PARTNER, track: true, semesterId: true, sectionId: true, semester: { select: { startsOn: true } }, roles: { where: { userId, role }, select: { sprint: true, pickedAt: true } } } });
  const [accounts, teams, badges, results] = await Promise.all([db.account.findMany({ ...GITHUB, where: { ...GITHUB.where, userId } }), loadTeamRoles(db, userId, now), db.badge.count({ where: { userId, kind: role } }), loadRoleResults(db, { userId, role, teamId: { in: mine.map(({ id }) => id) } }, now)]);
  return {
    role,
    name: roleBadgeLabel(role),
    has: badges > 0,
    teams: await Promise.all(
      // One that got a project a moment ago is on the page the next time.
      teams.flatMap((one) => mine.filter(({ id }) => id === one.id).map((team) => ({ ...one, team }))).map(async ({ id, name, sprints, team }) => {
        const { holders, ...sprint } = sprints.find(({ is }) => is === "now") ?? sprints.filter(({ is }) => is === "over").at(-1) ?? sprints[0]!;
        const classes = await classesOf(db, team, team.sectionId);
        const dates = sprintDates(TEAM_BADGES[team.track]!.sprints, sprint.sprint, classes);
        const pick = team.roles.find((one) => one.sprint === sprint.sprint);
        const yours = pick !== undefined;
        const repo = (await loadRoleRepos(db, [team], countsFrom(team.semester, classes))).get(id);
        const late = pick && dates && !inTime(pick.pickedAt, dates) ? PICKED_LATE : null;
        const not = late ?? whyNot(role, team, repo !== undefined);
        const before = results.filter((one) => one.teamId === id && one.sprint < sprint.sprint).map((one) => ({ sprint: one.sprint, is: one.is, given: one.given })).reverse();
        return { id, name, sprint, holder: holders[role]?.name ?? null, yours, not, progress: yours && not === null && repo && dates && sprint.is !== "ahead" ? roleProgress(role, repo, dates, now, { gitHubIds: accounts.map(({ accountId }) => accountId), pickedAt: pick?.pickedAt ?? null }) : null, helper: role === "TPM" ? { role } : repo ? roleHelper(role, repo, dates && dates.from < now ? dates.from : new Date(now.getTime() - TWO_WEEKS), now, nextClass(classes, now)) : null, before };
      }),
    ),
  };
}
