// The badge for a role on a team. The person who the team picked for a sprint gets it once the sprint is over and what the role holds
// was held (role-checks.ts). Like the team's badges, it's written down when someone looks. Server only.

import { writeAudit } from "../admin/write-audit";
import type { Db } from "../auth/store";
import { ROLE_BADGES, roleBadgeLabel, type RoleBadgeKind } from "../badges/badges";
import { repoOf } from "../github/store";
import { hasRole } from "../roles";
import { onProjectTeam, type Place } from "./access";
import { sprintWeeks } from "./board";
import { countsFrom, loadRepoWork, type RepoTeam } from "./milestones";
import { isEarned, notCounted, roleProgress, SHARED_CODE, type RoleProgress, type SprintDates } from "./role-checks";
import { roleHelper, type HelperRepo, type RoleHelper } from "./role-helpers";
import { loadTeamRoles, type RoleSprint } from "./roles";
import { classesOf } from "./classes";
import { TEAM_BADGES, type TeamBadgeSet } from "./sets";

type Classes = SprintDates["classes"];
/** What a helper looks back at while no sprint is on. */
const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;
const GITHUB = { where: { providerId: "github" }, select: { accountId: true } } as const;

/** Null while the calendar doesn't have its last class. */
export function sprintDates(sprints: TeamBadgeSet["sprints"], sprint: number, classes: Classes): SprintDates | null {
  const weeks = sprintWeeks(sprints, sprint);
  const until = classes.find(({ week }) => week === weeks.at(-1))?.startsAt;
  return until ? { weeks, from: classes.find(({ week }) => week === weeks[0]! - 1)?.startsAt ?? new Date(until.getTime() - weeks.length * 7 * 24 * 60 * 60 * 1000), until, classes } : null;
}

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

/** The team picked them before the sprint's last class. An empty role can be filled later too, and that only says who it was. */
const inTime = (pickedAt: Date, dates: SprintDates | null) => dates !== null && pickedAt < dates.until;

/** Gives the badges of sprints that are over, once for each role in each sprint. */
export async function giveRoleBadges(db: Db, teams: readonly (RepoTeam & { name: string; sectionId: string | null; semester: { startsOn: Date | null } })[], place: Place, now: Date): Promise<void> {
  const { sprints } = TEAM_BADGES[place.track]!;
  // Each section has classes on days of its own.
  const calendars = new Map(await Promise.all([...new Set(teams.map(({ sectionId }) => sectionId))].map(async (id) => [id, await classesOf(db, place, id)] as const)));
  const overFor = (teamId: string, sprint: number) => {
    const dates = sprintDates(sprints, sprint, calendars.get(teams.find(({ id }) => id === teamId)!.sectionId)!);
    return dates && dates.until <= now ? dates : null;
  };
  const picks = await db.teamRole.findMany({ where: { teamId: { in: teams.map(({ id }) => id) }, earnedAt: null, user: { ...hasRole("FELLOW"), status: "ACTIVE" } }, select: { teamId: true, sprint: true, role: true, userId: true, pickedAt: true, user: { select: { accounts: GITHUB } } } });
  const pending = picks.filter(({ teamId, role, sprint, pickedAt }) => inTime(pickedAt, overFor(teamId, sprint)) && isRoleBadge(role) && notCounted(role, teams.find(({ id }) => id === teamId)!.repoLabels.length > 0) === null);
  if (pending.length === 0) return;
  const repos = await loadRoleRepos(db, teams.filter(({ id }) => pending.some(({ teamId }) => teamId === id)), countsFrom(teams[0]?.semester, [...calendars.values()].flat()));
  for (const { teamId, sprint, role, userId, user } of pending) {
    const [repo, dates] = [repos.get(teamId), overFor(teamId, sprint)];
    if (!repo || !dates || !isRoleBadge(role) || !isEarned(roleProgress(role, repo, dates, now, user.accounts.map(({ accountId }) => accountId)), dates, now)) continue;
    await db.$transaction(async (tx) => {
      // Two people can look at once, and only the first one gives it.
      const { count } = await tx.teamRole.updateMany({ where: { teamId, sprint, role, userId, earnedAt: null }, data: { earnedAt: now } });
      if (count === 0) return;
      const given = await tx.badge.createMany({ data: [{ userId, kind: role }], skipDuplicates: true });
      if (given.count > 0) await writeAudit(tx, { actorId: null, action: "badge.given", targetType: "user", targetId: userId, metadata: { badge: role, team: teams.find(({ id }) => id === teamId)!.name, sprint } });
    });
  }
}

export type RolePage = {
  role: RoleBadgeKind;
  name: string;
  /** They have the badge, from whichever sprint, or from staff. */
  has: boolean;
  teams: { id: string; name: string; sprint: Pick<RoleSprint, "sprint" | "weeks" | "is">; /** Who has the role in it. */ holder: string | null; /** Whoever looks has it. */ yours: boolean; /** Why it can't be counted for this team now. */ not: string | null; /** Only for the one who has the role. */ progress: RoleProgress | null; /** What helps with the role, for the whole team. Without the app on its repo, only the TPM's links. */ helper: RoleHelper | null; /** Their sprints before this one. */ before: { sprint: number; earned: boolean; /** Picked after its last class. */ late: boolean }[] }[];
};

/** One role badge, for someone on a team: the sprint that's on now, or else the last one. The team sees what helps with the role, and only they see how their own is going. */
export async function loadRolePage(db: Db, userId: string, role: RoleBadgeKind, now: Date): Promise<RolePage> {
  const mine = await db.team.findMany({ where: onProjectTeam(userId, now), select: { id: true, name: true, repoUrl: true, repoLabels: true, track: true, semesterId: true, sectionId: true, semester: { select: { startsOn: true } }, roles: { where: { userId, role }, select: { sprint: true, earnedAt: true, pickedAt: true } } } });
  // First, so that a sprint that just ended shows its badge.
  for (const team of mine) await giveRoleBadges(db, [team], team, now);
  const [accounts, teams, badges, earned] = await Promise.all([db.account.findMany({ ...GITHUB, where: { ...GITHUB.where, userId } }), loadTeamRoles(db, userId, now), db.badge.count({ where: { userId, kind: role } }), db.teamRole.findMany({ where: { userId, role, earnedAt: { not: null } }, select: { teamId: true, sprint: true } })]);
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
        const isLate = (one: { sprint: number; pickedAt: Date }) => {
          const of = sprintDates(TEAM_BADGES[team.track]!.sprints, one.sprint, classes);
          return of !== null && !inTime(one.pickedAt, of);
        };
        const pick = team.roles.find((one) => one.sprint === sprint.sprint);
        const yours = pick !== undefined;
        const repo = (await loadRoleRepos(db, [team], countsFrom(team.semester, classes))).get(id);
        const late = pick && isLate(pick) ? "Your team picked you after the sprint's last class, so this one can't earn the badge." : null;
        const not = late ?? (team.repoUrl ? notCounted(role, team.repoLabels.length > 0) : null) ?? (repo ? null : `The platform can't count this yet, because your ${team.repoUrl ? "repo doesn't have CTP's GitHub app" : "team doesn't have a repo on the platform yet"}.`);
        const before = team.roles.filter((one) => one.sprint < sprint.sprint).map((one) => ({ sprint: one.sprint, earned: earned.some((each) => each.teamId === id && each.sprint === one.sprint), late: isLate(one) })).sort((a, b) => a.sprint - b.sprint);
        return { id, name, sprint, holder: holders[role]?.name ?? null, yours, not, progress: yours && not === null && repo && dates && sprint.is !== "ahead" ? roleProgress(role, repo, dates, now, accounts.map(({ accountId }) => accountId)) : null, helper: role === "TPM" ? { role } : repo ? roleHelper(role, repo, dates && dates.from < now ? dates.from : new Date(now.getTime() - TWO_WEEKS), now) : null, before };
      }),
    ),
  };
}
