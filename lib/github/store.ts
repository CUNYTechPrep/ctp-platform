// Keeps what GitHub's events say about the repos of teams. Anyone can install the app, so a repo that staff didn't put on a team
// is left out, and what was kept about it goes. So is the repo of an EPL partner's project: the app isn't for those. Server only.

import { Prisma } from "../../generated/prisma/client";
import type { Db, Tx } from "../auth/store";
import type { Change, GitHubEvent, Milestone, Repo } from "./events";

const ADDRESS = "https://github.com/";
/** owner/name in lowercase, from the address on a team. */
export const repoOf = (repoUrl: string): string => repoUrl.trim().slice(ADDRESS.length).replace(/\.git$/i, "").toLowerCase();

/** The teams that have one of these repos, of any semester, and whether an EPL partner follows them. */
export async function teamsWith(db: Db | Tx, names: readonly string[]) {
  if (names.length === 0) return [];
  const addresses = names.flatMap((name) => [`${ADDRESS}${name}`, `${ADDRESS}${name}.git`]);
  const teams = await db.team.findMany({ where: { OR: addresses.map((repoUrl) => ({ repoUrl: { equals: repoUrl, mode: "insensitive" as const } })) }, select: { id: true, repoUrl: true, partners: { take: 1, select: { userId: true } } } });
  // An underscore can stand for any letter in a search like that, so it's compared once more.
  return teams.map(({ id, repoUrl, partners }) => ({ id, repo: repoOf(repoUrl!), partner: partners.length > 0 })).filter(({ repo }) => names.includes(repo));
}

/** The ones that staff put on a team. Not one that a team with an EPL partner has, also when another team shares it. */
async function onATeam<T extends Pick<Repo, "full_name">>(db: Db | Tx, repos: readonly T[]): Promise<T[]> {
  const teams = await teamsWith(db, repos.map(({ full_name: name }) => name));
  return repos.filter(({ full_name: name }) => teams.some(({ repo }) => repo === name) && !teams.some(({ repo, partner }) => repo === name && partner));
}

/** What these teams' closed sprints say about their features. The sprints stay closed. */
export async function forgetFeaturesOf(db: Db | Tx, teamIds: string[]): Promise<void> {
  if (teamIds.length > 0) await db.teamSprint.updateMany({ where: { teamId: { in: teamIds }, featuresAll: { not: null } }, data: { featuresAll: null, featuresDone: null, featuresLeft: [], featureSizes: Prisma.DbNull } });
}
/** The same, for every team with one of these repos. */
const forgetFeatures = async (db: Db | Tx, names: readonly string[]) => forgetFeaturesOf(db, (await teamsWith(db, names)).map(({ id }) => id));

/** After staff changed a team: what was kept about a repo that isn't a team's anymore, or is a partner's now, goes at once. */
export async function forgetRepos(tx: Tx, repoUrls: readonly (string | null | undefined)[]): Promise<void> {
  const repos = [...new Set(repoUrls.flatMap((url) => (url ? [repoOf(url)] : [])))].map((name) => ({ full_name: name }));
  const stay = await onATeam(tx, repos);
  const gone = repos.filter((repo) => !stay.includes(repo)).map(({ full_name: name }) => name);
  if (gone.length === 0) return;
  await tx.gitHubRepo.deleteMany({ where: { fullName: { in: gone } } });
  await forgetFeatures(tx, gone);
}

/** GitHub can send two at once, so nothing here goes wrong when a row is there already. */
async function keepRepo(db: Db, { id, full_name: fullName, private: isPrivate, updated_at: changedAt }: Repo, installationId: string) {
  // Another repo had that name before.
  await db.gitHubRepo.deleteMany({ where: { fullName, id: { not: id } } });
  // Without a time, an event can only make it private, as of now.
  const asOf = changedAt ?? (isPrivate ? new Date() : null);
  const { count } = await db.gitHubRepo.createMany({ data: [{ id, fullName, installationId, ...(asOf && { private: isPrivate, privateAsOf: asOf }) }], skipDuplicates: true });
  if (count > 0) return;
  await db.gitHubRepo.updateMany({ where: { id }, data: { fullName, installationId } });
  if (asOf === null || isPrivate === undefined) return;
  // Events come in any order, two at once, or again. So what's there and what's new are compared where they're kept, in one go: the
  // newer one wins, private wins a tie, and so does private without a time.
  const wins = isPrivate && !changedAt;
  await db.$executeRaw`
    UPDATE "github_repos" SET "private" = ${isPrivate}, "privateAsOf" = GREATEST("privateAsOf", ${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    WHERE "id" = ${id} AND (
      ${wins} OR "private" IS NULL OR "privateAsOf" IS NULL
      OR "privateAsOf" < (${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      OR (${isPrivate} AND "privateAsOf" = (${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC'))
    )`;
}

async function keepMilestone(db: Db, repoId: string, { number, ...data }: Milestone) {
  const { count } = await db.gitHubMilestone.createMany({ data: [{ repoId, number, ...data }], skipDuplicates: true });
  if (count === 0) await db.gitHubMilestone.updateMany({ where: { repoId, number, changedAt: { lte: data.changedAt } }, data });
}

/** Something just left a milestone. GitHub's count can still have it, so a count that's the same as before is one too many. */
async function leaveMilestone(db: Db, repoId: string, milestone: Milestone) {
  const before = await db.gitHubMilestone.findUnique({ where: { repoId_number: { repoId, number: milestone.number } }, select: { issues: true } });
  await keepMilestone(db, repoId, before?.issues === milestone.issues ? { ...milestone, issues: Math.max(0, milestone.issues - 1) } : milestone);
}

async function keepChange(db: Db, repoId: string, change: Change) {
  switch (change.is) {
    case "issue": {
      const { issue: { number, ...data }, milestone, leaves } = change;
      if (milestone) await keepMilestone(db, repoId, milestone);
      if (leaves) await leaveMilestone(db, repoId, leaves);
      const { count } = await db.gitHubIssue.createMany({ data: [{ repoId, number, ...data }], skipDuplicates: true });
      if (count > 0) return;
      // A new milestone is two events in the same second, the old one off and the new one on, and they can come the other way around.
      const newer = leaves && data.milestone === null ? { OR: [{ changedAt: { lt: data.changedAt } }, { changedAt: data.changedAt, milestone: leaves.number }] } : { changedAt: { lte: data.changedAt } };
      await db.gitHubIssue.updateMany({ where: { repoId, number, ...newer }, data });
      return;
    }
    case "issue gone":
      if (change.leaves) await leaveMilestone(db, repoId, change.leaves);
      await db.gitHubBlock.deleteMany({ where: { OR: [{ repoId, number: change.number }, { byRepoId: repoId, byNumber: change.number }] } });
      await db.gitHubIssue.deleteMany({ where: { repoId, number: change.number } });
      return;
    case "block": {
      const { on, blocked, by } = change;
      const row = { repoId: blocked.repoId, number: blocked.number, byRepoId: by.repoId, byNumber: by.number };
      if (!on) await db.gitHubBlock.deleteMany({ where: row });
      // Nothing about a repo that the platform doesn't know.
      else if ((await db.gitHubRepo.count({ where: { id: { in: [blocked.repoId, by.repoId] } } })) === new Set([blocked.repoId, by.repoId]).size) await db.gitHubBlock.createMany({ data: [row], skipDuplicates: true });
      return;
    }
    case "milestone":
      return keepMilestone(db, repoId, change.milestone);
    case "milestone gone":
      await db.gitHubIssue.updateMany({ where: { repoId, milestone: change.number }, data: { milestone: null } });
      await db.gitHubMilestone.deleteMany({ where: { repoId, number: change.number } });
      return;
    case "review": {
      const { id, pull, reviewerId, approved, submittedAt } = change;
      await db.gitHubReview.createMany({ data: [{ id, repoId, pull, reviewerId, approved, submittedAt }], skipDuplicates: true });
      return;
    }
    case "review gone":
      await db.gitHubReview.deleteMany({ where: { id: change.id, repoId } });
      return;
    case "comment": {
      const { id, pull, authorId, at } = change;
      await db.gitHubComment.createMany({ data: [{ id, repoId, pull, authorId, at }], skipDuplicates: true });
      return;
    }
    case "comment gone":
      await db.gitHubComment.deleteMany({ where: { id: change.id, repoId } });
      return;
    case "build":
      await db.gitHubBuild.createMany({ data: [{ repoId, ...change.build }], skipDuplicates: true });
      return;
    case "alert": {
      const { alert: { kind, number, ...data }, known } = change;
      const { count } = known ? { count: 0 } : await db.gitHubAlert.createMany({ data: [{ repoId, kind, number, ...data }], skipDuplicates: true });
      if (count === 0) await db.gitHubAlert.updateMany({ where: { repoId, kind, number, changedAt: { lte: data.changedAt } }, data });
      return;
    }
    case "alert gone":
      await db.gitHubAlert.deleteMany({ where: { repoId, kind: change.kind, number: change.number } });
  }
}

/** Whoever calls it has checked that the event is from GitHub. The same event twice changes nothing. */
export async function keepEvent(db: Db, event: GitHubEvent): Promise<void> {
  const { installationId } = event;
  if (event.of === "app") {
    const { added, removed } = event;
    const left = { installationId, ...(removed !== "all" && { id: { in: removed.map(({ id }) => id) } }) };
    await forgetFeatures(db, (await db.gitHubRepo.findMany({ where: left, select: { fullName: true } })).map(({ fullName }) => fullName));
    await db.gitHubRepo.deleteMany({ where: left });
    const kept = await onATeam(db, added);
    // By the name too, because an old event sent again can have the name from before, of a repo that's still on a team.
    await db.gitHubRepo.deleteMany({ where: { OR: added.filter((repo) => !kept.includes(repo)).map(({ id, full_name: fullName }) => ({ id, fullName })) } });
    await forgetFeatures(db, added.filter((repo) => !kept.includes(repo)).map(({ full_name: name }) => name));
    for (const repo of kept) await keepRepo(db, repo, installationId);
    return;
  }
  const { repo, change } = event;
  if ((await onATeam(db, [repo])).length === 0) {
    await db.gitHubRepo.deleteMany({ where: { id: repo.id } });
    await forgetFeatures(db, [repo.full_name]);
    return;
  }
  await keepRepo(db, repo, installationId);
  await keepChange(db, repo.id, change);
}
