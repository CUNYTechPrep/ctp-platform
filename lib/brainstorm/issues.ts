// The issue titles a team may see in Brainstorm, and that go to the AI there: the ones in its own repo, and of the teams that share a
// project with it, unless that's another private repo. The platform has nothing of a partner's repo, so those teams have none. Server only.

import type { Db } from "../auth/store";
import { countsFrom, loadRepoWork, type RepoTeam } from "../team-badges/milestones";
import type { Issue } from "./shapes";

export type KnownIssue = Issue & { week: number | null; labels: string[]; /** The keys of the open ones it waits for, among these. */ blockedBy: string[] };
/** Enough for the open ones, and it keeps a question small. */
const MOST = 150;

export async function issuesFor(db: Db, own: RepoTeam & { semester: { startsOn: Date | null } }, others: readonly (RepoTeam & { name: string })[]): Promise<{ /** Its own repo has the app. */ own: boolean; issues: KnownIssue[] }> {
  const repos = await loadRepoWork(db, [own, ...others], countsFrom(own.semester, []));
  const ours = repos.get(own.id);
  const seen = new Set<string>();
  const issues = [{ id: own.id, name: null }, ...others].flatMap(({ id, name }) => {
    const repo = repos.get(id);
    if (!repo || (repo.isPrivate && repo.repoId !== ours?.repoId)) return [];
    return repo.issues.flatMap(({ number, title, week, labels, closedAt }): KnownIssue[] => {
      const key = `${repo.repoId}#${number}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ key, number, title, url: `${repo.url}/issues/${number}`, team: repo.repoId === ours?.repoId ? null : name, open: closedAt === null, week, labels, blockedBy: [] }];
    });
  });
  // The open ones first, and then the newest.
  const most = issues.sort((a, b) => Number(b.open) - Number(a.open) || Number(a.team !== null) - Number(b.team !== null) || b.number - a.number).slice(0, MOST);
  const repoIds = [...new Set([...repos.values()].map(({ repoId }) => repoId))];
  const open = new Set(most.flatMap((issue) => (issue.open ? [issue.key] : [])));
  const blocks = repoIds.length === 0 ? [] : await db.gitHubBlock.findMany({ where: { repoId: { in: repoIds }, byRepoId: { in: repoIds } }, orderBy: [{ byNumber: "asc" }] });
  const waitsFor = (key: string) => blocks.filter(({ repoId, number }) => `${repoId}#${number}` === key).map(({ byRepoId, byNumber }) => `${byRepoId}#${byNumber}`).filter((by) => open.has(by));
  return { own: ours !== undefined, issues: most.map((issue) => (issue.open ? { ...issue, blockedBy: waitsFor(issue.key) } : issue)) };
}
