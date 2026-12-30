// What the platform knows about a pull request that a fellow linked in a weekly entry: whose it is, whether they reviewed it or commented on it, whether it's
// merged, and whether it says that it closes an issue. Only from what GitHub's events told us about a team's repo. It's something to look at, and it decides nothing.

import type { Db } from "../auth/store";
import { DIMENSIONS, type Claims, type Dimension } from "../homework/entry";

export type PullState = "draft" | "open" | "merged" | "closed";
export const pullState = ({ mergeSha, closedAt, draft }: { mergeSha: string | null; closedAt: Date | null; draft: boolean }): PullState => (mergeSha ? "merged" : closedAt ? "closed" : draft ? "draft" : "open");

/** "unknown" when the app isn't on that repo, or the pull request is from before it was. */
export type PullCheck = { theirs: boolean; state: PullState; /** We have a review of theirs on someone else's. False can also mean that GitHub never told us about it. */ reviewed: boolean; /** They wrote something under someone else's, and maybe reviewed it too. */ commented: boolean; /** Then not everyone can open it. */ isPrivate: boolean; /** Null when GitHub hasn't told us about it since we started to look. */ closes: boolean | null } | "unknown";
export type PullChecks = Partial<Record<Dimension, PullCheck>>;

/** The repo and the number in a link to a pull request on GitHub. Null for any other link. */
export function pullIn(link: string): { repo: string; number: number } | null {
  const [, repo, number] = /^https:\/\/(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d{1,9})(?:[/?#]|$)/i.exec(link.trim()) ?? [];
  return repo ? { repo: repo.toLowerCase(), number: Number(number) } : null;
}

/** For each of these entries of one fellow, the parts that link a pull request. */
export async function checkPulls(db: Db, userId: string, entries: readonly Pick<Claims, Dimension>[]): Promise<PullChecks[]> {
  const linked = entries.map((claims) => DIMENSIONS.flatMap(({ id }) => {
    const pull = pullIn(claims[id].link);
    return pull ? [{ id, ...pull }] : [];
  }));
  const all = linked.flat();
  if (all.length === 0) return entries.map(() => ({}));
  const accounts = await db.account.findMany({ where: { userId, providerId: "github" }, select: { accountId: true } });
  const ids = accounts.map(({ accountId }) => accountId);
  const numbers = all.map(({ number }) => number);
  const repos = await db.gitHubRepo.findMany({
    where: { fullName: { in: [...new Set(all.map(({ repo }) => repo))] } },
    select: {
      fullName: true,
      private: true,
      issues: { where: { pull: true, number: { in: numbers } }, select: { number: true, authorId: true, mergeSha: true, closedAt: true, draft: true, closes: true } },
      reviews: { where: { pull: { in: numbers }, reviewerId: { in: ids } }, select: { pull: true } },
      comments: { where: { pull: { in: numbers }, authorId: { in: ids } }, select: { pull: true } },
    },
  });
  const check = ({ repo, number }: { repo: string; number: number }): PullCheck => {
    const known = repos.find(({ fullName }) => fullName === repo);
    const found = known?.issues.find((pull) => pull.number === number);
    // We never keep a review or a comment of theirs on their own pull request, so with one it's someone else's.
    const reviewed = known?.reviews.some(({ pull }) => pull === number) ?? false;
    const commented = known?.comments.some(({ pull }) => pull === number) ?? false;
    // Without who opened it, or without their GitHub account, "someone else's" could be wrong.
    if (!known || !found || ids.length === 0 || (found.authorId === null && !reviewed && !commented)) return "unknown";
    const theirs = found.authorId !== null && ids.includes(found.authorId);
    return { theirs, state: pullState(found), reviewed: !theirs && reviewed, commented: !theirs && commented, isPrivate: known.private === true, closes: found.closes };
  };
  return linked.map((parts) => Object.fromEntries(parts.map(({ id, ...pull }) => [id, check(pull)])));
}
