// What other teams took out of a team's Backlog (take.ts), until its next sprint starts. It says which team took it and who has it
// now, by the same rule as the backlog of all teams (holders.ts). We don't keep who took it. Server only.

import type { Db } from "../auth/store";
import { repoOf } from "../github/store";
import { holdersIn } from "./holders";
import type { Holders } from "./shared";
import { sharingOf } from "./shared-service";

export type TakenIssue = { number: number; title: string; url: string; /** The team that took it. */ by: string; /** Who has it now, also when it went on to a third team. */ who: Holders; /** When they took it. */ at: string };

/** Nothing for a repo that's private, or that isn't the team's anymore. One that the team has again isn't gone. */
export async function takenFromTeam(db: Db, team: { id: string; repoUrl: string | null; repoLabels: readonly string[] }, now: Date): Promise<TakenIssue[]> {
  if (!team.repoUrl) return [];
  const name = repoOf(team.repoUrl);
  const repo = await db.gitHubRepo.findUnique({ where: { fullName: name }, select: { id: true, private: true } });
  if (repo?.private !== false) return [];
  const takes = await db.issueTake.findMany({ where: { fromId: team.id, repoId: repo.id, settledAt: { not: null }, endsAt: { gt: now } }, orderBy: { startedAt: "desc" }, select: { number: true, settledAt: true, team: { select: { name: true } } } });
  if (takes.length === 0) return [];
  const own = team.repoLabels.map((label) => label.toLowerCase());
  const sharing = await sharingOf(db, team.repoUrl, now);
  // When no other team has the repo anymore, we know nobody by name. Someone can still have it.
  const holdersOf = sharing ? await holdersIn(db, sharing) : (assigneeIds: readonly string[]) => ({ names: [], more: assigneeIds.length > 0 });
  // The title is what it's called now.
  const issues = await db.gitHubIssue.findMany({ where: { repoId: repo.id, number: { in: takes.map(({ number }) => number) } }, select: { number: true, title: true, labels: true, assigneeIds: true } });
  return takes.flatMap((take, at) => {
    const issue = issues.find(({ number }) => number === take.number);
    const isLast = takes.findIndex(({ number }) => number === take.number) === at;
    return issue && isLast && !issue.labels.some((label) => own.includes(label.toLowerCase())) ? [{ number: issue.number, title: issue.title, url: `https://github.com/${name}/issues/${issue.number}`, by: take.team.name, who: holdersOf(issue.assigneeIds), at: take.settledAt!.toISOString() }] : [];
  });
}
