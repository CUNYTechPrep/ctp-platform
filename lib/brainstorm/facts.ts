// What a board needs to know from GitHub and the class: the issues a team may see here, its own and those of the other teams of its app, unless
// that's another private repo. The platform has nothing of a partner's repo, so those teams have none. Server only.

import type { Db } from "../auth/store";
import { sprintOf } from "../team-badges/board";
import { classesOf } from "../team-badges/classes";
import { PLATFORM } from "../github/platform";
import { repoOf } from "../github/repo-name";
import { countsFrom, kindOf, loadRepoWork, type RepoTeam } from "../team-badges/milestones";
import type { TeamBadgeSet } from "../team-badges/sets";
import { fromOutside } from "../team-badges/writers";
import { isLive } from "../team-plan/live";
import { sizeOf } from "../team-plan/sizes";
import type { TrackName } from "../permissions";
import { TYPES, type BoardIssue, type Facts } from "./board";
import { carriedFrom } from "./outgoing";

export type FactTeam = RepoTeam & { name: string; track: TrackName; semesterId: string; sectionId: string | null };
type Own = FactTeam & { cohortId: string; semester: { startsOn: Date | null } };

export type KnownFacts = Facts & { /** Its own repo has the app. */ hasIssues: boolean; /** Opened by someone on a team of that repo, on GitHub or here. The AI gets no other ones, because anyone can open an issue in a public repo. */ fromTeams: Set<string>; /** The own ones that someone else opened and nobody planned. The plan doesn't offer them. */ outside: Set<string> };

const GITHUB = { where: { providerId: "github" }, select: { accountId: true } } as const;

export async function loadFacts(db: Db, own: Own, others: readonly FactTeam[], sprints: TeamBadgeSet["sprints"], weeks: { week: number; due: Date }[], members: readonly { id: string; userId: string; name: string }[], now: Date): Promise<KnownFacts> {
  const teams = [own, ...others];
  const repos = await loadRepoWork(db, teams, countsFrom(own.semester, []));
  const ours = repos.get(own.id);
  const seen = teams.filter(({ id }) => { const repo = repos.get(id); return repo && (!repo.isPrivate || repo.repoId === ours?.repoId); });
  const classes = new Map(await Promise.all(seen.map(async (team) => [team.id, await classesOf(db, team, team.sectionId)] as const)));
  const names = [...new Set(seen.map(({ repoUrl }) => repoUrl!))];
  const repoIds = [...new Set(seen.map(({ id }) => repos.get(id)!.repoId))];
  const [accounts, blocks, writers] = await Promise.all([
    db.user.findMany({ where: { id: { in: members.map(({ userId }) => userId) } }, select: { id: true, accounts: GITHUB } }),
    repoIds.length === 0 ? [] : db.gitHubBlock.findMany({ where: { repoId: { in: repoIds }, byRepoId: { in: repoIds } }, orderBy: [{ byRepoId: "asc" }, { byNumber: "asc" }] }),
    names.length === 0 ? [] : db.teamMember.findMany({ where: { team: { repoUrl: { in: names } } }, select: { team: { select: { repoUrl: true } }, user: { select: { accounts: GITHUB } } } }),
  ]);

  const outside = ours ? await fromOutside(db, repoOf(own.repoUrl!), own.repoLabels, ours.issues.filter(({ closedAt }) => closedAt === null)) : new Set<number>();
  const issues = new Map<string, BoardIssue>();
  const fromTeams = new Set<string>();
  for (const repoId of repoIds) {
    // Several teams can share a repo. Each issue is there once, as the team's whose label it has, the own team first.
    const here = seen.filter(({ id }) => repos.get(id)!.repoId === repoId);
    const work = repos.get(here[0]!.id)!;
    const wrote = new Set(writers.flatMap(({ team, user }) => (here.some(({ repoUrl }) => repoUrl === team.repoUrl) ? user.accounts.map(({ accountId }) => accountId) : [])));
    for (const { number, title, labels, week, closedAt, assigneeIds, authorId } of work.issues) {
      const theirs = here.find(({ repoLabels }) => repoLabels.length === 0 || labels.some((label) => repoLabels.includes(label)));
      const team = theirs ?? here[0]!;
      const key = `${repoId}#${number}`;
      if (authorId === PLATFORM || (authorId !== null && wrote.has(authorId))) fromTeams.add(key);
      issues.set(key, {
        key,
        number,
        title,
        url: `${work.url}/issues/${number}`,
        open: closedAt === null,
        // An issue template can put a kind on for anyone, which is what `outside` is about.
        own: theirs?.id === own.id && (own.repoLabels.length > 0 || week !== null || TYPES.some((type) => labels.includes(type))),
        team: { id: team.id, name: team.name },
        size: sizeOf(labels),
        carried: carriedFrom(labels),
        ...(isLive(labels) && { live: true }),
        ...(kindOf(labels) !== null && { kind: kindOf(labels)! }),
        week,
        due: classes.get(team.id)?.find((one) => one.week === week)?.startsAt ?? null,
        assigneeIds,
        blockedBy: [],
      });
    }
  }
  for (const { repoId, number, byRepoId, byNumber } of blocks) {
    const [blocked, by] = [issues.get(`${repoId}#${number}`), `${byRepoId}#${byNumber}`];
    if (blocked?.open && issues.get(by)?.open) blocked.blockedBy.push(by);
  }
  return {
    team: { id: own.id, name: own.name },
    weeks,
    sprintOf: (week) => Math.max(1, sprintOf(sprints, week)),
    members: members.map(({ id, userId, name }) => ({ id, name, gitHubIds: accounts.find((one) => one.id === userId)?.accounts.map(({ accountId }) => accountId) ?? [] })),
    issues: [...issues.values()],
    now,
    hasIssues: ours !== undefined,
    // The list is for the instructor of its class, and the repo is one where anyone can read what they do.
    canLive: ours !== undefined && !ours.isPrivate && own.sectionId !== null,
    fromTeams,
    outside: new Set([...outside].map((number) => `${ours!.repoId}#${number}`)),
  };
}
