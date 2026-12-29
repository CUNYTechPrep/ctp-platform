// What else a fellow did in the week they write about, for their own entry page: their standup notes, their roles, and what GitHub's events say
// about them in their teams' repos. Only for themselves. Server only.

import type { Db } from "../auth/store";
import { repoOf } from "../github/store";
import { isFilledIn, type Standup } from "../standup/notes";
import { standupsOf } from "../standup/service";
import { onTeam } from "../team-badges/access";
import { sprintOf } from "../team-badges/board";
import { TEAM_BADGES } from "../team-badges/sets";
import type { HomeworkPlace } from "./access";

export type GitHubItem = { link: string; number: number; title: string; what: "Pull request, merged" | "Pull request, open" | "Pull request, closed" | "Your review" };
export type EntryActivity = {
  standups: (Standup & { week: number; team: string })[];
  /** The sprint of the week, and 0 before the first one or on a track without sprints. */
  sprint: number;
  /** The roles they have in that sprint. */
  roles: string[];
  /** Null when we can't look: none of their teams' repos has the app, or we don't know their GitHub account. */
  gitHub: GitHubItem[] | null;
  /** Their teams whose repo doesn't have the app. */
  without: string[];
};

/** The week they write about goes from its class to the next one. */
export async function loadEntryActivity(db: Db, { place: { sectionId, track: ownTrack }, userId, week, now }: { place: HomeworkPlace; userId: string; week: number; now: Date }): Promise<EntryActivity> {
  const [teams, classes, accounts] = await Promise.all([
    db.team.findMany({ where: onTeam(userId, now), orderBy: { name: "asc" }, select: { id: true, name: true, track: true, repoUrl: true, roles: { where: { userId }, select: { sprint: true, role: true } } } }),
    db.classSession.findMany({ where: { sectionId, week: { gte: week } }, orderBy: { startsAt: "asc" }, take: 2, select: { week: true, startsAt: true } }),
    db.account.findMany({ where: { userId, providerId: "github" }, select: { accountId: true } }),
  ]);
  const teamIds = teams.map(({ id }) => id);
  const linked = teams.flatMap(({ name, repoUrl }) => (repoUrl ? [{ team: name, repo: repoOf(repoUrl) }] : []));
  // The class at the end of the week is where they said what they did in it.
  const weeks = [week + 1, week];
  const [notes, repos] = await Promise.all([Promise.all(weeks.map((one) => standupsOf(db, teamIds, one))), db.gitHubRepo.findMany({ where: { fullName: { in: linked.map(({ repo }) => repo) } }, select: { id: true, fullName: true } })]);
  const ids = accounts.map(({ accountId }) => accountId);
  const from = classes.find((one) => one.week === week)?.startsAt;
  const until = classes.find((one) => one.week > week)?.startsAt;
  const roles = teams.flatMap(({ track, roles: picks }) => {
    const { sprints, roles: all } = TEAM_BADGES[track]!;
    return all.filter(({ id }) => picks.some(({ role, sprint }) => role === id && sprint === sprintOf(sprints, week))).map(({ name }) => name);
  });
  const own = TEAM_BADGES[ownTrack];
  return {
    standups: weeks.flatMap((one, at) => teams.map(({ id, name }) => ({ week: one, team: name, ...notes[at]!(id, userId) })).filter(isFilledIn)),
    sprint: own ? sprintOf(own.sprints, week) : 0,
    roles: [...new Set(roles)],
    gitHub: repos.length > 0 && ids.length > 0 ? await loadGitHub(db, { repos, ids, from, until, now }) : null,
    without: linked.filter(({ repo }) => !repos.some(({ fullName }) => fullName === repo)).map(({ team }) => team),
  };
}

async function loadGitHub(db: Db, { repos, ids, from, until, now }: { repos: { id: string; fullName: string }[]; ids: string[]; from?: Date; until?: Date; now: Date }): Promise<GitHubItem[]> {
  if (!from) return [];
  const during = { gte: from, ...(until && { lt: until }) };
  const inRepo = { in: repos.map(({ id }) => id) };
  // One that's open is from now, so it isn't part of a week that's over.
  const isNow = from <= now && (!until || now < until);
  const [own, reviews] = await Promise.all([
    db.gitHubIssue.findMany({ where: { repoId: inRepo, pull: true, authorId: { in: ids }, OR: [{ closedAt: during }, ...(isNow ? [{ closedAt: null }] : [])] }, orderBy: { number: "desc" }, take: 50, select: { repoId: true, number: true, title: true, mergeSha: true, closedAt: true } }),
    db.gitHubReview.findMany({ where: { repoId: inRepo, reviewerId: { in: ids }, submittedAt: during }, orderBy: { submittedAt: "desc" }, take: 100, select: { repoId: true, pull: true } }),
  ]);
  const reviewed = reviews.filter(({ repoId, pull }, at) => reviews.findIndex((one) => one.repoId === repoId && one.pull === pull) === at);
  const pulls = await db.gitHubIssue.findMany({ where: { OR: reviewed.map(({ repoId, pull }) => ({ repoId, number: pull })) }, select: { repoId: true, number: true, title: true, authorId: true } });
  const link = (repoId: string, number: number) => `https://github.com/${repos.find(({ id }) => id === repoId)!.fullName}/pull/${number}`;
  return [
    ...own.map(({ repoId, number, title, mergeSha, closedAt }): GitHubItem => ({ link: link(repoId, number), number, title, what: mergeSha ? "Pull request, merged" : closedAt ? "Pull request, closed" : "Pull request, open" })),
    ...reviewed.flatMap(({ repoId, pull }): GitHubItem[] => {
      const of = pulls.find((one) => one.repoId === repoId && one.number === pull);
      // A comment on their own pull request is a review for GitHub, and isn't one here.
      return of?.authorId && ids.includes(of.authorId) ? [] : [{ link: link(repoId, pull), number: pull, title: of?.title ?? "Pull request", what: "Your review" }];
    }),
  ];
}
