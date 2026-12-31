// The database side of "All teams" on the Backlog (shared.ts), and taking an issue that no team has. The repo is always worked out from a team that someone
// is on now, and never comes from the browser. Server only.

import type { Db } from "../auth/store";
import { repoOf, teamsWith } from "../github/store";
import { NotDone, type OpenRepo } from "../github/write";
import { startOfDayInNewYork } from "../homework/weeks";
import { semesterNow } from "../semesters";
import { plansOnTeam } from "../team-badges/access";
import { loadRepoWork } from "../team-badges/milestones";
import { knownWriters } from "../team-badges/writers";
import { sizeOf } from "../team-plan/sizes";
import type { Item } from "./outgoing";
import type { About } from "./service";
import { sharedPage, TAKES_A_DAY, whyNotFree, type SharedPage, type Sharing } from "./shared";

/** The teams that share a repo now. Null for a team with a repo of its own, for a repo that's private or that we don't know, and when a team with an EPL partner has it. */
export async function sharingOf(db: Db, repoUrl: string | null, now: Date): Promise<Sharing | null> {
  if (!repoUrl) return null;
  const name = repoOf(repoUrl);
  const [repo, all] = await Promise.all([db.gitHubRepo.findUnique({ where: { fullName: name }, select: { id: true, private: true } }), teamsWith(db, [name])]);
  if (repo?.private !== false || all.some(({ partner }) => partner)) return null;
  const ids = all.map(({ id }) => id);
  const [ever, today] = await Promise.all([
    db.team.findMany({ where: { id: { in: ids } }, orderBy: { name: "asc" }, select: { id: true, name: true, repoLabels: true } }),
    db.team.findMany({ where: { id: { in: ids }, semester: semesterNow(now) }, select: { id: true } }),
  ]);
  const labels = ({ repoLabels }: (typeof ever)[number]) => repoLabels.map((label) => label.toLowerCase());
  const teams = ever.filter(({ id }) => today.some((one) => one.id === id)).map((team) => ({ id: team.id, name: team.name, labels: labels(team) }));
  return teams.length < 2 ? null : { repoId: repo.id, name, teams, taken: ever.flatMap(labels) };
}

/** Whether this team shares its repo, for the way there. */
export const sharesRepo = async (db: Db, repoUrl: string | null, now: Date) => (await sharingOf(db, repoUrl, now)) !== null;

/** Every open issue of the repo, for someone on one of its teams now. Null for anyone else, and where no other team has it. */
export async function loadShared(db: Db, userId: string, teamId: string, now: Date): Promise<SharedPage | null> {
  const team = await db.team.findFirst({ where: { AND: [{ id: teamId }, plansOnTeam(userId, now)] }, select: { id: true, repoUrl: true, repoLabels: true } });
  const sharing = team && (await sharingOf(db, team.repoUrl, now));
  const work = sharing && (await loadRepoWork(db, [team], now)).get(team.id);
  if (!work || work.isPrivate) return null;
  const open = work.issues.filter(({ closedAt }) => closedAt === null);
  const writers = await knownWriters(db, sharing.name, open.map(({ authorId }) => authorId));
  return sharedPage(
    open.map(({ number, title, labels, assigneeIds, authorId, week }) => ({ number, title, url: `${work.url}/issues/${number}`, size: sizeOf(labels), open: true, pull: false, labels, assigned: assigneeIds.length > 0, known: week !== null || (authorId !== null && writers.has(authorId)) })),
    sharing,
    teamId,
    `${work.url}/issues`,
  );
}

/** Asks GitHub whether an issue is free right now. */
export async function lookAtFree(db: Db, repo: OpenRepo, repoUrl: string | null, number: number, now: Date): Promise<{ title: string; sharing: Sharing } | string> {
  const sharing = await sharingOf(db, repoUrl, now);
  if (!sharing) return "Your team doesn't share its repo with another team now.";
  const issue = await repo.issue(number).catch((error: unknown) => { if (error instanceof NotDone && error.status !== undefined && error.status < 500) return null; throw error; });
  if (!issue) return "We can't find it on GitHub now.";
  const [kept, week] = await Promise.all([
    db.gitHubIssue.findUnique({ where: { repoId_number: { repoId: sharing.repoId, number } }, select: { authorId: true } }),
    issue.milestone === null ? null : db.gitHubMilestone.findFirst({ where: { repoId: sharing.repoId, number: issue.milestone, week: { not: null } }, select: { number: true } }),
  ]);
  const author = kept?.authorId ?? null;
  const known = week !== null || (author !== null && (await knownWriters(db, sharing.name, [author])).has(author));
  return whyNotFree({ open: issue.state === "open", pull: issue.pull, labels: issue.labels, assigned: issue.assignees.length > 0, known }, sharing) ?? { title: issue.title, sharing };
}

export type TakeItem = Extract<Item, { is: "take" }>;
/** The list of one: the issue, the team's own label and the one who asked. A string says why it can't be taken. */
export async function listTake(db: Db, repo: OpenRepo, { team, userId, members, facts }: About, number: number, now: Date): Promise<TakeItem | string> {
  if ((await db.boardPublish.count({ where: { teamId: team.id, way: "TAKE", startedAt: { gte: startOfDayInNewYork(now) }, sent: { gt: 0 } } })) >= TAKES_A_DAY) return `Your team took ${TAKES_A_DAY} issues today. It can take more tomorrow.`;
  const found = await lookAtFree(db, repo, team.repoUrl, number, now);
  if (typeof found === "string") return found;
  const own = team.repoLabels.map((label) => label.toLowerCase());
  // The way GitHub writes it. Publish never makes a team's label.
  const label = (await repo.labels()).find((name) => own.includes(name.toLowerCase()));
  if (!label) return `The repo doesn't have your team's label ${team.repoLabels.map((name) => `“${name}”`).join(" or ")}. ${"Make it on GitHub first."}`;
  const me = members.find((one) => one.userId === userId)!;
  return { is: "take", card: `${found.sharing.repoId}#${number}`, number, title: found.title, team: team.name, label, who: { member: me.id, name: me.name, accountId: facts.members.find(({ id }) => id === me.id)?.gitHubIds[0] ?? null }, result: { is: "waiting" } };
}

/** For this long nobody else can take it. It ends by itself, so a press that stopped halfway keeps nothing. */
const LOCK_MS = 90 * 1000;
/** Only one team at a time takes an issue. Null when another one is at it. */
export async function lockTake(db: Db, repoId: string, number: number, teamId: string, now: Date): Promise<string | null> {
  await db.issueTake.deleteMany({ where: { repoId, number, startedAt: { lt: new Date(now.getTime() - LOCK_MS) } } });
  const [row] = await db.issueTake.createManyAndReturn({ data: [{ repoId, number, teamId, startedAt: now }], skipDuplicates: true, select: { id: true } });
  return row?.id ?? null;
}
export const unlockTake = async (db: Db, id: string) => void (await db.issueTake.deleteMany({ where: { id } }));
