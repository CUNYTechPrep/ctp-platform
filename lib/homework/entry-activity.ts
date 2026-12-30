// What else a fellow did in the week they write about, for their own entry page: their standup notes, their roles, and what GitHub's events say
// about them in their teams' repos, and about their reviews in the repos of the teams that are connected with theirs. Only for themselves. Server only.

import type { Db } from "../auth/store";
import { pullState, type PullState } from "../github/pull-checks";
import { repoOf } from "../github/store";
import { isFilledIn, type Standup } from "../standup/notes";
import { standupsOf } from "../standup/service";
import { onTeam } from "../team-badges/access";
import { sprintOf } from "../team-badges/board";
import { linkedRepos } from "../teams/linked-work";
import { TEAM_BADGES } from "../team-badges/sets";
import type { HomeworkPlace } from "./access";

/** A pull request as it is now. `state` is null for one from before the app came. */
export type PullToUse = { link: string; number: number; title: string; state: PullState | null; /** Not everyone who reads the entry can open it then. */ isPrivate: boolean };
/** Each pull request once: their own, then the ones they reviewed, then the ones they only commented on. */
export type OwnPulls = { created: PullToUse[]; reviewed: PullToUse[]; commented: PullToUse[] };
export type EntryActivity = {
  standups: (Standup & { week: number; team: string })[];
  /** The sprint of the week, and 0 before the first one or on a track without sprints. */
  sprint: number;
  /** The roles they have in that sprint. */
  roles: string[];
  /** Null when we can't look: none of their teams' repos has the app, nor one of a connected team, or we don't know their GitHub account. */
  gitHub: OwnPulls | null;
  /** Their teams whose repo doesn't have the app. */
  without: string[];
};

/** The week they write about goes from its class to the next one. */
export async function loadEntryActivity(db: Db, { place: { sectionId, track: ownTrack }, userId, week, now }: { place: HomeworkPlace; userId: string; week: number; now: Date }): Promise<EntryActivity> {
  const [teams, classes, accounts] = await Promise.all([
    db.team.findMany({ where: onTeam(userId, now), orderBy: { name: "asc" }, select: { id: true, name: true, plansHere: true, noProject: true, track: true, repoUrl: true, roles: { where: { userId }, select: { sprint: true, role: true } } } }),
    db.classSession.findMany({ where: { sectionId, week: { gte: week } }, orderBy: { startsAt: "asc" }, take: 2, select: { week: true, startsAt: true } }),
    db.account.findMany({ where: { userId, providerId: "github" }, select: { accountId: true } }),
  ]);
  const teamIds = teams.map(({ id }) => id);
  const linked = teams.flatMap(({ name, repoUrl }) => (repoUrl ? [{ team: name, repo: repoOf(repoUrl) }] : []));
  // The class at the end of the week is where they said what they did in it.
  const weeks = [week + 1, week];
  const own = linked.map(({ repo }) => repo);
  const others = (await linkedRepos(db, teamIds)).filter((repo) => !own.includes(repo));
  const [notes, repos] = await Promise.all([Promise.all(weeks.map((one) => standupsOf(db, teamIds, one))), db.gitHubRepo.findMany({ where: { fullName: { in: [...own, ...others] } }, select: { id: true, fullName: true, private: true } })]);
  const ids = accounts.map(({ accountId }) => accountId);
  const from = classes.find((one) => one.week === week)?.startsAt;
  const until = classes.find((one) => one.week > week)?.startsAt;
  const roles = teams.filter(({ plansHere, noProject }) => plansHere && !noProject).flatMap(({ track, roles: picks }) => {
    const { sprints, roles: all } = TEAM_BADGES[track]!;
    return all.filter(({ id }) => picks.some(({ role, sprint }) => role === id && sprint === sprintOf(sprints, week))).map(({ name }) => name);
  });
  const set = TEAM_BADGES[ownTrack];
  return {
    standups: weeks.flatMap((one, at) => teams.map(({ id, name }) => ({ week: one, team: name, ...notes[at]!(id, userId) })).filter(isFilledIn)),
    sprint: set ? sprintOf(set.sprints, week) : 0,
    roles: [...new Set(roles)],
    gitHub: repos.length > 0 && ids.length > 0 ? await loadGitHub(db, { repos, own, ids, from, until, now }) : null,
    without: linked.filter(({ repo }) => !repos.some(({ fullName }) => fullName === repo)).map(({ team }) => team),
  };
}

/** `own` are the repos of their teams. In the others, only what they reviewed is looked at. */
async function loadGitHub(db: Db, { repos, own: ownRepos, ids, from, until, now }: { repos: { id: string; fullName: string; private: boolean | null }[]; own: readonly string[]; ids: string[]; from?: Date; until?: Date; now: Date }): Promise<OwnPulls> {
  if (!from) return { created: [], reviewed: [], commented: [] };
  const during = { gte: from, ...(until && { lt: until }) };
  const inAny = { in: repos.map(({ id }) => id) };
  const inRepo = { in: repos.filter(({ fullName }) => ownRepos.includes(fullName)).map(({ id }) => id) };
  // One from an earlier week that's still open is from now, so it isn't part of a week that's over.
  const isNow = from <= now && (!until || now < until);
  const about = { repoId: true, number: true, title: true, authorId: true, mergeSha: true, closedAt: true, draft: true } as const;
  const [own, reviews, comments] = await Promise.all([
    db.gitHubIssue.findMany({ where: { repoId: inRepo, pull: true, authorId: { in: ids }, OR: [{ openedAt: during }, { closedAt: during }, ...(isNow ? [{ closedAt: null }] : [])] }, orderBy: { number: "desc" }, take: 50, select: about }),
    db.gitHubReview.findMany({ where: { repoId: inAny, reviewerId: { in: ids }, submittedAt: during }, distinct: ["repoId", "pull"], orderBy: { submittedAt: "desc" }, take: 50, select: { repoId: true, pull: true } }),
    db.gitHubComment.findMany({ where: { repoId: inRepo, authorId: { in: ids }, at: during }, distinct: ["repoId", "pull"], orderBy: { at: "desc" }, take: 50, select: { repoId: true, pull: true } }),
  ]);
  const same = (one: { repoId: string; pull: number }) => (two: { repoId: string; pull: number }) => one.repoId === two.repoId && one.pull === two.pull;
  const others = [...reviews, ...comments];
  const pulls = others.length === 0 ? [] : await db.gitHubIssue.findMany({ where: { pull: true, OR: others.map(({ repoId, pull }) => ({ repoId, number: pull })) }, select: about });
  const show = (repoId: string, number: number, pull?: (typeof pulls)[number]): PullToUse => {
    const repo = repos.find(({ id }) => id === repoId)!;
    return { link: `https://github.com/${repo.fullName}/pull/${number}`, number, title: pull?.title ?? "Pull request", state: pull ? pullState(pull) : null, isPrivate: repo.private === true };
  };
  const someoneElses = (list: typeof reviews) => list.flatMap(({ repoId, pull }) => {
    const of = pulls.find((one) => one.repoId === repoId && one.number === pull);
    // A comment on their own pull request can be a review for GitHub, and isn't one here.
    return of?.authorId && ids.includes(of.authorId) ? [] : [show(repoId, pull, of)];
  });
  return {
    created: own.map((pull) => show(pull.repoId, pull.number, pull)),
    reviewed: someoneElses(reviews),
    commented: someoneElses(comments.filter((one) => !reviews.some(same(one)))),
  };
}
