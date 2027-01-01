// The database side of "All teams" on the Backlog (shared.ts), and what a team can take from it. The repo is always worked out from a team that someone
// is on now, and never comes from the browser. Server only.

import type { Db, Tx } from "../auth/store";
import { repoOf, teamsWith } from "../github/store";
import { NotDone, type OpenRepo } from "../github/write";
import { startOfDayInNewYork } from "../homework/weeks";
import { semesterNow } from "../semesters";
import { plansOnTeam } from "../team-badges/access";
import { knownWriters } from "../team-badges/writers";
import { sizeOf } from "../team-plan/sizes";
import { sharedWith } from "../teams/shared-projects";
import { readBoard } from "./board";
import { holdersIn } from "./holders";
import type { Item } from "./outgoing";
import { isGoing, type About } from "./service";
import { FROM_ONE_TEAM_A_DAY, sharedPage, takenFrom, TAKES_A_DAY, teamsOf, whyNotFree, type SharedPage, type Sharing, type SharingTeam } from "./shared";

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

/** The other teams of this team's app that plan here, have the same repo, and have a label of their own. Only those take issues from each other, and never teams that just help. */
export async function appOf(db: Db, sharing: Sharing, teamId: string): Promise<string[]> {
  const ids = (await sharedWith(db, [teamId])).get(teamId)?.app?.others.map(({ id }) => id) ?? [];
  const here = await db.team.findMany({ where: { id: { in: ids.filter((id) => sharing.teams.some((one) => one.id === id && one.labels.length > 0)) }, plansHere: true, noProject: false }, select: { id: true } });
  return here.map(({ id }) => id);
}

const DAY_MS = 24 * 60 * 60 * 1000;
type Kept = { number: number; milestone: number | null; leftWeeks: number[]; openedAt: Date | null };
/** Says of an issue whether its team may still need it: it was ever in a week, it was opened less than a day ago, a pull request closes it, the team planned something with it here, or its press is on its way. */
export async function heldBy(db: Db | Tx, repoId: string, teamIds: readonly string[], now: Date): Promise<(issue: Kept, teamId: string) => boolean> {
  const theirs = { teamId: { in: [...teamIds] } };
  const [pulls, boards, over, going] = await Promise.all([
    db.gitHubIssue.findMany({ where: { repoId, pull: true, closedAt: null }, select: { closing: true } }),
    db.sprintBoard.findMany({ where: { ...theirs, endsAt: { gt: now } }, select: { teamId: true, sprint: true, board: true } }),
    db.teamSprint.findMany({ where: { ...theirs, closedAt: { not: null } }, select: { teamId: true, sprint: true } }),
    db.boardPublish.findMany({ where: { ...theirs, ...isGoing(now) }, select: { teamId: true } }),
  ]);
  const closing = new Set(pulls.flatMap((pull) => pull.closing));
  const planned = new Set(boards.filter((row) => !over.some((one) => one.teamId === row.teamId && one.sprint === row.sprint)).flatMap((row) => {
    const { changes, drafts } = readBoard(row.board);
    return [...Object.keys(changes), ...[...Object.values(changes), ...drafts].flatMap(({ blockedBy }) => blockedBy ?? [])].map((key) => `${row.teamId} ${key}`);
  }));
  return ({ number, milestone, leftWeeks, openedAt }, teamId) => milestone !== null || leftWeeks.length > 0 || openedAt === null || openedAt.getTime() > now.getTime() - DAY_MS || closing.has(number) || planned.has(`${teamId} ${repoId}#${number}`) || going.some((one) => one.teamId === teamId);
}

/** Every open issue of the repo, for someone on one of its teams now. Null for anyone else, and where no other team has it. */
export async function loadShared(db: Db, userId: string, teamId: string, now: Date, /** They can also take one from another team of the app here. */ fromTeams = false): Promise<SharedPage | null> {
  const team = await db.team.findFirst({ where: { AND: [{ id: teamId }, plansOnTeam(userId, now)] }, select: { id: true, repoUrl: true } });
  const sharing = team && (await sharingOf(db, team.repoUrl, now));
  if (!sharing) return null;
  const [open, weeks, app] = await Promise.all([
    db.gitHubIssue.findMany({ where: { repoId: sharing.repoId, pull: false, closedAt: null }, orderBy: { number: "asc" }, select: { number: true, title: true, labels: true, assigneeIds: true, authorId: true, milestone: true, leftWeeks: true, openedAt: true } }),
    db.gitHubMilestone.findMany({ where: { repoId: sharing.repoId, week: { not: null } }, select: { number: true } }),
    fromTeams ? appOf(db, sharing, teamId) : [],
  ]);
  const [writers, isHeld, holdersOf] = await Promise.all([knownWriters(db, sharing.name, open.map(({ authorId }) => authorId)), heldBy(db, sharing.repoId, app, now), holdersIn(db, sharing)]);
  const url = `https://github.com/${sharing.name}/issues`;
  return sharedPage(
    open.map((issue) => ({
      number: issue.number, title: issue.title, url: `${url}/${issue.number}`, size: sizeOf(issue.labels),
      open: true, pull: false, labels: issue.labels, assigned: issue.assigneeIds.length > 0, who: holdersOf(issue.assigneeIds),
      known: weeks.some(({ number }) => number === issue.milestone) || (issue.authorId !== null && writers.has(issue.authorId)),
      held: teamsOf(issue.labels, sharing).some(({ id }) => isHeld(issue, id)),
    })),
    sharing,
    teamId,
    url,
    app,
  );
}

export type Found = { title: string; sharing: Sharing; labels: string[]; /** The team that has it. Null when none does. */ from: SharingTeam | null };
/** Asks GitHub whether a team can take an issue right now. `fromTeams` is false while they only take what no team has. */
export async function lookToTake(db: Db, repo: OpenRepo, team: { id: string; repoUrl: string | null }, number: number, now: Date, fromTeams: boolean): Promise<Found | string> {
  const sharing = await sharingOf(db, team.repoUrl, now);
  if (!sharing) return "Your team doesn't share its repo with another team now.";
  const issue = await repo.issue(number).catch((error: unknown) => { if (error instanceof NotDone && error.status !== undefined && error.status < 500) return null; throw error; });
  if (!issue) return "We can't find it on GitHub now.";
  const [kept, week] = await Promise.all([
    db.gitHubIssue.findUnique({ where: { repoId_number: { repoId: sharing.repoId, number } }, select: { authorId: true, leftWeeks: true, openedAt: true } }),
    issue.milestone === null ? null : db.gitHubMilestone.findFirst({ where: { repoId: sharing.repoId, number: issue.milestone, week: { not: null } }, select: { number: true } }),
  ]);
  const author = kept?.authorId ?? null;
  const known = week !== null || (author !== null && (await knownWriters(db, sharing.name, [author])).has(author));
  const looked = { open: issue.state === "open", pull: issue.pull, labels: issue.labels, assigned: issue.assignees.length > 0, known };
  const found = { title: issue.title, sharing, labels: issue.labels };
  const others = teamsOf(issue.labels, sharing).filter(({ id }) => id !== team.id);
  if (!fromTeams || others.length === 0) return whyNotFree(looked, sharing) ?? { ...found, from: null };
  const app = await appOf(db, sharing, team.id);
  const isHeld = await heldBy(db, sharing.repoId, app, now);
  const from = takenFrom({ ...looked, held: others.some(({ id }) => isHeld({ number, milestone: issue.milestone, leftWeeks: kept?.leftWeeks ?? [], openedAt: kept?.openedAt ?? null }, id)) }, sharing, team.id, app);
  return from ? { ...found, from } : askFirst(others.map(({ name }) => name));
}
/** The only thing we say about it, whatever the reason is. */
export const askFirst = (names: readonly string[]) => `This one can't be taken now. Ask ${new Intl.ListFormat("en").format(names)}.`;

/** The open issues of a team that wait for this one on GitHub, in the same repo. They still do after it moved. */
async function waitsFor(db: Db, repoId: string, number: number, { labels }: SharingTeam): Promise<string[]> {
  const blocks = await db.gitHubBlock.findMany({ where: { repoId, byRepoId: repoId, byNumber: number }, select: { number: true } });
  if (blocks.length === 0) return [];
  const issues = await db.gitHubIssue.findMany({ where: { repoId, pull: false, closedAt: null, number: { in: blocks.map((one) => one.number) } }, orderBy: { number: "asc" }, select: { title: true, labels: true } });
  return issues.filter((issue) => issue.labels.some((label) => labels.includes(label.toLowerCase()))).map(({ title }) => title);
}

/** Why the team can't take another one today, or null. */
export const tookEnough = async (db: Db | Tx, teamId: string, now: Date): Promise<string | null> =>
  (await db.boardPublish.count({ where: { teamId, way: "TAKE", startedAt: { gte: startOfDayInNewYork(now) }, sent: { gt: 0 } } })) >= TAKES_A_DAY ? `Your team took ${TAKES_A_DAY} issues today. It can take more tomorrow.` : null;

export type TakeItem = Extract<Item, { is: "take" }>;
/** The list of one: the issue, the team's own label and the one who asked. A string says why it can't be taken. */
export async function listTake(db: Db, repo: OpenRepo, { team, userId, members, facts }: About, number: number, now: Date, fromTeams: boolean): Promise<TakeItem | string> {
  const today = startOfDayInNewYork(now);
  const enough = await tookEnough(db, team.id, now);
  if (enough) return enough;
  const found = await lookToTake(db, repo, team, number, now, fromTeams);
  if (typeof found === "string") return found;
  const { from, sharing, labels } = found;
  if (from && (await db.issueTake.count({ where: { fromId: from.id, startedAt: { gte: today } } })) >= FROM_ONE_TEAM_A_DAY) return `${FROM_ONE_TEAM_A_DAY} issues left ${from.name} today, and that's the most for one day. Try again tomorrow, or ask them.`;
  const own = team.repoLabels.map((label) => label.toLowerCase());
  // The way GitHub writes it. Publish never makes a team's label.
  const label = (await repo.labels()).find((name) => own.includes(name.toLowerCase()));
  if (!label) return `The repo doesn't have your team's label ${team.repoLabels.map((name) => `“${name}”`).join(" or ")}. Make it on GitHub first.`;
  const me = members.find((one) => one.userId === userId)!;
  return {
    is: "take", card: `${sharing.repoId}#${number}`, number, title: found.title, team: team.name, label,
    who: { member: me.id, name: me.name, accountId: facts.members.find(({ id }) => id === me.id)?.gitHubIds[0] ?? null },
    from: from && { id: from.id, name: from.name, labels: labels.filter((name) => from.labels.includes(name.toLowerCase())), waits: await waitsFor(db, sharing.repoId, number, from) },
    result: { is: "waiting" },
  };
}
