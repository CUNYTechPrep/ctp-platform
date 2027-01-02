// Brainstorm (docs/brainstorm.md): the board of a team's sprint, one step on it, and one question to the AI. The board is the team's: everyone on it sees it, and
// nobody else has a page with it. An idea goes to the AI and isn't kept. Of a question only the number of tokens stays, without who asked. Server only.

import { Prisma } from "../../generated/prisma/client";
import { addTokens, type AskRouter, type Tokens } from "../ai/classroom-router";
import type { Db, Tx } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import { isFlagEnabled } from "../experiments/flags";
import { repoOf } from "../github/store";
import { takeTry } from "../homework/ai-tries";
import { BRAINSTORM_HELP_NOTE, CARD_HELP_NOTE } from "../homework/help-note";
import { lockFellow } from "../homework/hints";
import { soundsLikeTrouble } from "../homework/reply-rules";
import { startOfDayInNewYork } from "../homework/weeks";
import { NO_NAME } from "../profiles/name";
import type { Role } from "../roles";
import { plansOnTeam } from "../team-badges/access";
import { classesOf } from "../team-badges/classes";
import { sprintsNow } from "../team-badges/roles";
import { TEAM_BADGES } from "../team-badges/sets";
import { sharedWith } from "../teams/shared-projects";
import { askBoard, askTrouble, plannedOn } from "./ask";
import { withBacklog } from "./backlog";
import { digest, emptyBoard, readBoard, suggest, takeStep, viewOf, type Board, type Refused, type Step } from "./board";
import { loadFacts, type KnownFacts } from "./facts";
import type { NewIssuePage } from "./new-issue";
import { readItems } from "./outgoing";
import { pickOf, toStep, type PickPage, type PickStep } from "./pick";
import { ASKS_A_DAY, CHECKS_A_DAY, KEPT_FOR_ASKING, PAUSE, type AskedBoard, type BoardAnswer, type BoardPage } from "./shapes";

const TEAM = { id: true, name: true, project: true, northStar: true, track: true, cohortId: true, semesterId: true, sectionId: true, repoUrl: true, repoLabels: true, brainstorms: true, semester: { select: { startsOn: true } } } as const;
/** The teams someone is on whose staff turned it on. A partner's team never has it, also when it has a partner since then. */
export const brainstormsOnTeam = (userId: string, now: Date) => ({ ...plansOnTeam(userId, now), brainstorms: true, partners: { none: {} } });
/** The teams someone is on that can pick their work on the plan of a sprint. A partner's team never can: nothing is written to a partner's repo. */
export const picksOnTeam = (userId: string, now: Date) => ({ ...plansOnTeam(userId, now), partners: { none: {} } });
/** A board is opened in Brainstorm, or by the plan of its sprint, which shows and changes much less of it. One new issue, or one that they take, goes to GitHub without a board. */
export type Way = "BOARD" | "PICK" | "ISSUE" | "TAKE";
const ON = { BOARD: brainstormsOnTeam, PICK: picksOnTeam, ISSUE: picksOnTeam, TAKE: picksOnTeam } as const;
const teamsFor = (db: Db, where: object) => db.team.findMany({ where, orderBy: { name: "asc" }, select: TEAM });
export type Team = Awaited<ReturnType<typeof teamsFor>>[number];

/** A board goes this long after its sprint's last class. */
export const KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A press of Publish that didn't say anything for this long has stopped. */
export const SILENT = 90 * 1000;
export const isGoing = (now: Date) => ({ startedAt: { not: null }, endedAt: null, beatAt: { gt: new Date(now.getTime() - SILENT) } });
const asksToday = (db: Db | Tx, teamId: string, now: Date, forHelp = false) => db.brainstormAsk.count({ where: { teamId, forHelp, createdAt: { gte: startOfDayInNewYork(now) } } });

/** Whether someone can open the board of this team, or of any of theirs, for what leads there. */
export const canBrainstorm = async (db: Db, { userId, roles, teamId }: { userId: string; roles: readonly Role[]; teamId?: string }, now: Date) => (await db.team.count({ where: { AND: [brainstormsOnTeam(userId, now), { id: teamId }] } })) > 0 && isFlagEnabled(db, "brainstorm", { personId: userId, roles });

/** Who's on a team, and the other teams of its app. Those are looked up each time, so it stops when the sharing does. */
async function around(db: Db, team: Team) {
  const [rows, shared] = await Promise.all([
    db.teamMember.findMany({ where: { teamId: team.id, leftAt: null, user: { AND: [{ status: "ACTIVE" as const }, notDroppedFrom(team.cohortId)] } }, orderBy: { user: { name: "asc" } }, select: { id: true, userId: true, user: { select: { name: true } } } }),
    sharedWith(db, [team.id]),
  ]);
  const ids = shared.get(team.id)?.app?.others.map(({ id }) => id) ?? [];
  return { members: rows.map(({ id, userId: who, user }) => ({ id, userId: who, name: user.name.trim() || NO_NAME })), others: ids.length === 0 ? [] : await teamsFor(db, { id: { in: ids } }) };
}

export type About = { team: Team; way: Way; userId: string; sprint: number; /** The ones open to plan. */ sprints: number[]; /** The ones that nobody plans yet. */ later: number[]; endsAt: Date; facts: KnownFacts; /** Asks again what GitHub says, for example once nobody else can change the board. */ look: (db: Db | Tx) => Promise<KnownFacts>; shares: string[]; members: { id: string; userId: string; name: string }[] };
/** What a board is about: the sprint they asked for, or the first one that can be planned now. Null when there's none. A sprint opens in the class where it starts (sprintsNow). */
async function loadAbout(db: Db, team: Team, userId: string, asked: number | null, now: Date, way: Way = "BOARD"): Promise<About | null> {
  const set = TEAM_BADGES[team.track];
  if (!set) return null;
  const [all, closed, classes, { members, others }] = await Promise.all([
    sprintsNow(db, team, now),
    db.teamSprint.findMany({ where: { teamId: team.id, closedAt: { not: null } }, select: { sprint: true } }),
    classesOf(db, team, team.sectionId),
    around(db, team),
  ]);
  const open = all.filter(({ sprint, plans, lastClass }) => plans && lastClass !== null && !closed.some((one) => one.sprint === sprint));
  const one = open.find(({ sprint }) => sprint === asked) ?? (asked === null ? open[0] : undefined);
  if (!one) return null;
  const weeks = one.weeks.flatMap((week) => { const due = classes.find((each) => each.week === week)?.startsAt; return due ? [{ week, due }] : []; });
  const look = (at: Db | Tx) => loadFacts(at as Db, team, others, set.sprints, weeks, members, now);
  return { team, way, userId, sprint: one.sprint, sprints: open.map(({ sprint }) => sprint), later: all.flatMap(({ sprint, is, plans }) => (is === "ahead" && !plans ? [sprint] : [])), endsAt: one.lastClass!, facts: await look(db), look, shares: others.map(({ name }) => name), members };
}

/** The same for one new issue. It's in the Backlog, so it has no sprint. */
async function aboutIssue(db: Db, team: Team, userId: string, now: Date, way: "ISSUE" | "TAKE"): Promise<About | null> {
  const set = TEAM_BADGES[team.track];
  if (!set) return null;
  const { members, others } = await around(db, team);
  const look = (at: Db | Tx) => loadFacts(at as Db, team, others, set.sprints, [], members, now);
  return { team, way, userId, sprint: 0, sprints: [], later: [], endsAt: now, facts: await look(db), look, shares: others.map(({ name }) => name), members };
}

const ROW = { sprint: true, board: true, version: true, reviewed: true, updatedAt: true } as const;
type Row = { sprint: number; board: unknown; version: number; reviewed: number; updatedAt: Date };
const rowOf = (db: Db | Tx, teamId: string, sprint: number): Promise<Row | null> => db.sprintBoard.findUnique({ where: { teamId_sprint: { teamId, sprint } }, select: ROW });

type Sprint = Pick<About, "sprint" | "sprints" | "later">;
/** `row` is null before the first change. `board` has the team's whole Backlog, also what's still kept with other sprints. */
type Shown = { row: Row | null; board: Board; gave: { row: Row; board: Board }[]; versions: string };
function shownOf(rows: readonly Row[], { sprint, sprints, later }: Sprint): Shown {
  const row = rows.find((one) => one.sprint === sprint) ?? null;
  const others = rows.filter((one) => one !== row);
  const { board, gave } = withBacklog(row ? readBoard(row.board) : emptyBoard(sprint), others.map((one) => ({ sprint: one.sprint, board: readBoard(one.board), is: later.includes(one.sprint) ? ("later" as const) : sprints.includes(one.sprint) ? ("open" as const) : ("over" as const) })));
  return { row, board, gave: gave.map((one) => ({ row: others.find((other) => other.sprint === one.sprint)!, board: one.board })), versions: rows.map((one) => `${one.sprint}-${one.version}`).join("_") };
}
const rowsOf = (db: Db | Tx, teamId: string): Promise<Row[]> => db.sprintBoard.findMany({ where: { teamId }, orderBy: { sprint: "asc" }, select: ROW });
const showBoard = async (db: Db | Tx, { team, ...sprint }: About): Promise<Shown> => shownOf(await rowsOf(db, team.id), sprint);

/** How far a teammate's press of Publish is. Null while nobody is at it. */
async function publishingOf(db: Db, teamId: string, now: Date): Promise<BoardPage["publishing"]> {
  const row = await db.boardPublish.findFirst({ where: { teamId, ...isGoing(now) }, orderBy: { startedAt: "desc" }, select: { items: true } });
  const items = row ? readItems(row.items) : [];
  return items.length > 0 ? { done: items.filter(({ result }) => !["waiting", "sending"].includes(result.is)).length, all: items.length } : null;
}
/** Something that changes with the board, with the sprints that are open to plan, with what GitHub said about the repos on it, with who's on the team, with the day, with whether it has live coding, and with a press of Publish. */
async function stampOf(db: Db, { team, sprint, sprints, later, facts, members }: Pick<About, "team" | "sprint" | "sprints" | "later" | "facts" | "members">, { versions }: Shown, publishing: BoardPage["publishing"]): Promise<string> {
  const repoIds = [...new Set(facts.issues.map(({ key }) => key.slice(0, key.lastIndexOf("#"))))];
  // GitHub says who blocks what apart from the issue. The answers of a day start again at midnight.
  const rest = digest([members.map(({ id, name }) => `${id} ${name}`).sort(), facts.issues.flatMap(({ key, blockedBy }) => blockedBy.map((by) => `${key} ${by}`)).sort(), startOfDayInNewYork(facts.now), sprints, later, facts.canLive === true]);
  return [team.id, sprint, versions, await latestOf(db, repoIds), rest, publishing ? `${publishing.done}-${publishing.all}` : ""].join(".");
}
async function latestOf(db: Db, repoIds: string[]): Promise<number> {
  if (repoIds.length === 0) return 0;
  const { _max } = await db.gitHubIssue.aggregate({ where: { repoId: { in: repoIds } }, _max: { changedAt: true } });
  return _max.changedAt?.getTime() ?? 0;
}

async function toPage(db: Db, about: About, shown: Shown, hasAi: boolean, now: Date): Promise<BoardPage> {
  const { team, userId, sprint, sprints, facts, shares, members } = about;
  const publishing = await publishingOf(db, team.id, now);
  const [used, stamp] = await Promise.all([asksToday(db, team.id, now), stampOf(db, about, shown, publishing)]);
  const left = hasAi ? Math.max(0, ASKS_A_DAY - used) : null;
  const { row } = shown;
  const view = viewOf(shown.board, facts);
  return {
    ...view,
    teamId: team.id,
    name: team.name,
    northStar: team.northStar,
    sprint,
    sprints,
    weeks: facts.weeks.map(({ week, due }) => ({ week, due: due.toISOString() })),
    members: members.map(({ id, userId: who, name }) => ({ id, name, you: who === userId })),
    repoUrl: team.repoUrl,
    hasIssues: facts.hasIssues,
    canLive: facts.canLive === true,
    labels: team.repoLabels,
    others: othersOf(facts, view.cards),
    shares,
    left,
    unread: left !== null && left > KEPT_FOR_ASKING && row !== null && row.version > row.reviewed && view.cards.length > 1,
    publishing,
    stamp,
  };
}
const othersOf = ({ issues, team }: KnownFacts, cards: readonly { key: string }[]) =>
  issues.filter(({ key, open }) => open && !cards.some((card) => card.key === key)).map(({ key, title, url, team: whose }) => ({ key, title, url, team: whose.id === team.id ? null : whose.name, here: false }));

/** One of their teams, while they're on it and it has Brainstorm. */
export const mine = async (db: Db, userId: string, teamId: string, now: Date) => (await teamsFor(db, { AND: [{ id: teamId }, brainstormsOnTeam(userId, now)] }))[0];

/** One of their teams, while they're on it and it can do this. */
export const mineFor = async (db: Db, userId: string, teamId: string, now: Date, way: Way) => (await teamsFor(db, { AND: [{ id: teamId }, ON[way](userId, now)] }))[0];

/** What the board of one of their teams is about. Null for someone else, and for a sprint that's over. A new issue has neither a board nor a sprint. */
export async function openBoard(db: Db, userId: string, { teamId, sprint }: { teamId: string; sprint: number }, now: Date, way: Way = "BOARD"): Promise<About | null> {
  const team = await mineFor(db, userId, teamId, now, way);
  if (!team) return null;
  return way === "ISSUE" || way === "TAKE" ? aboutIssue(db, team, userId, now, way) : loadAbout(db, team, userId, sprint, now, way);
}
/** The teams of someone that have it, and the board of the one they asked for, or of the first. */
export async function loadBrainstorm(db: Db, userId: string, asked: { team: string | null; sprint: number | null }, hasAi: boolean, now: Date): Promise<{ teams: { id: string; name: string }[]; /** The team that's open. */ here: string | null; page: BoardPage | null }> {
  const teams = await teamsFor(db, brainstormsOnTeam(userId, now));
  const team = teams.find(({ id }) => id === asked.team) ?? teams[0];
  const names = teams.map(({ id, name }) => ({ id, name }));
  if (!team) return { teams: names, here: null, page: null };
  const about = (await loadAbout(db, team, userId, asked.sprint, now)) ?? (asked.sprint === null ? null : await loadAbout(db, team, userId, null, now));
  return { teams: names, here: team.id, page: about && (await toPage(db, about, await showBoard(db, about), hasAi, now)) };
}

/** The board as it is now, or that it's still the same. Null for someone whose team doesn't have it, or for a sprint that's over. */
export async function lookAtBoard(db: Db, userId: string, asked: { teamId: string; sprint: number; stamp: string }, hasAi: boolean, now: Date): Promise<BoardAnswer | null> {
  const team = await mine(db, userId, asked.teamId, now);
  const about = team && (await loadAbout(db, team, userId, asked.sprint, now));
  if (!about) return null;
  const shown = await showBoard(db, about);
  if ((await stampOf(db, about, shown, await publishingOf(db, about.team.id, now))) === asked.stamp) return { is: "same" };
  return { is: "board", page: await toPage(db, about, shown, hasAi, now) };
}

/** For this long nobody else can take an issue that a team is taking, and nothing here changes it. */
export const MOVING_MS = 90 * 1000;
/** The issues that are moving from or to this team right now. Nothing here changes one meanwhile. */
export async function movingNow(db: Db | Tx, teamId: string, now: Date): Promise<string[]> {
  const rows = await db.issueTake.findMany({ where: { settledAt: null, fromId: { not: null }, startedAt: { gt: new Date(now.getTime() - MOVING_MS) }, OR: [{ teamId }, { fromId: teamId }] }, select: { repoId: true, number: true } });
  return rows.map(({ repoId, number }) => `${repoId}#${number}`);
}

/** What a board says about one issue: its own changes, and what waits for it. */
const aboutKey = ({ changes, drafts }: Board, key: string) => [changes[key] ?? null, ...Object.entries(changes).flatMap(([card, { blockedBy }]) => (blockedBy?.includes(key) ? [card] : [])), ...drafts.flatMap(({ id, blockedBy }) => (blockedBy?.includes(key) ? [id] : []))];

/** Changes a board while nobody else can. Null when they left the team meanwhile, or it was turned off. `change` gets what GitHub says by then, because a card can have become an issue while this waited. */
async function changeBoard<T extends { board: Board }>(db: Db, { team, way, userId, sprint, sprints, later, endsAt, look }: About, now: Date, change: (board: Board, facts: KnownFacts) => T | Refused, /** The version that the AI looked at. */ looked: number | null = null): Promise<T | Refused | null> {
  return db.$transaction(async (tx) => {
    await lockFellow(tx, userId);
    await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${team.id} FOR NO KEY UPDATE`;
    if ((await tx.team.count({ where: { AND: [{ id: team.id }, ON[way](userId, now)] } })) === 0) return null;
    const where = { teamId_sprint: { teamId: team.id, sprint } };
    if ((await tx.teamSprint.count({ where: { teamId: team.id, sprint, closedAt: { not: null } } })) > 0) return null;
    const row = await tx.sprintBoard.upsert({ where, create: { teamId: team.id, sprint, board: emptyBoard(sprint), endsAt, updatedAt: now }, update: { endsAt }, select: ROW });
    const { board, gave } = shownOf(await rowsOf(tx, team.id), { sprint, sprints, later });
    const result = change(board, await look(tx));
    if (!("board" in result)) return result;
    for (const key of await movingNow(tx, team.id, now)) {
      if (JSON.stringify(aboutKey(board, key)) !== JSON.stringify(aboutKey(result.board, key))) return { ok: false, gone: false, message: "Another team is taking that issue right now. Try again in two minutes." };
    }
    // The Backlog is here now, so it isn't kept with the other sprints anymore. That's no news for the AI there.
    for (const { row: other, board: left } of gave) await tx.sprintBoard.update({ where: { teamId_sprint: { teamId: team.id, sprint: other.sprint } }, data: { board: left as unknown as Prisma.InputJsonValue, version: { increment: 1 }, ...(other.reviewed === other.version && { reviewed: { increment: 1 } }) } });
    // Whoever writes also clears out what's too old, of any team.
    const old = { endsAt: { lt: new Date(now.getTime() - KEEP_DAYS * DAY_MS) } };
    await tx.sprintBoard.deleteMany({ where: old });
    await tx.boardPublish.deleteMany({ where: old });
    const version = row.version + 1;
    await tx.sprintBoard.update({ where, data: { board: result.board as unknown as Prisma.InputJsonValue, version, updatedAt: now, // What someone else changed meanwhile is still new to it.
      ...(looked === row.version && { reviewed: version }) } });
    return result;
  });
}

/** Whether part of the team's Backlog is still kept with the board of another sprint. */
export const backlogElsewhere = async (db: Db | Tx, about: About): Promise<boolean> => (await showBoard(db, about)).gave.length > 0;
/** The board as it's saved, or that part of the Backlog is with another sprint now. It looks under the same lock as `changeBoard`, and changes nothing. */
export const boardAsItIs = (db: Db, about: About): Promise<{ board: Board; version: number } | "elsewhere" | null> =>
  db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${about.team.id} FOR NO KEY UPDATE`;
    if (await backlogElsewhere(tx, about)) return "elsewhere";
    const row = await rowOf(tx, about.team.id, about.sprint);
    return row && { board: readBoard(row.board), version: row.version };
  });
/** Keeps the team's whole Backlog with this board. Null when there's no board yet, and nothing to put on one. */
export async function takeBacklog(db: Db, about: About, now: Date): Promise<{ board: Board; version: number } | null> {
  if (await backlogElsewhere(db, about)) await changeBoard(db, about, now, (board) => ({ board }));
  const row = await rowOf(db, about.team.id, about.sprint);
  return row && { board: readBoard(row.board), version: row.version };
}

/** The work of a sprint, for the plan of someone on the team. Null where it can't be picked here: no app on the repo, a private one, or a sprint that isn't open to plan. */
export async function loadPick(db: Db, userId: string, asked: { teamId: string; sprint: number }, now: Date): Promise<PickPage | null> {
  const about = await openBoard(db, userId, asked, now, "PICK");
  return about && toPick(db, about, now);
}
/** Its repo has the app, and we know that it's public. */
const isPublic = async (db: Db, repoUrl: string | null) => repoUrl !== null && (await db.gitHubRepo.findUnique({ where: { fullName: repoOf(repoUrl) }, select: { private: true } }))?.private === false;
async function toPick(db: Db, about: About, now: Date): Promise<PickPage | null> {
  const { team, sprint, facts, members } = about;
  if (!team.repoUrl || !facts.hasIssues || !(await isPublic(db, team.repoUrl))) return null;
  const { board } = await showBoard(db, about);
  const all = pickOf(board, facts);
  // Someone on the team can still plan one of those, on GitHub or in Brainstorm.
  const picks = { ...all, cards: all.cards.filter(({ key, spot, changed }) => spot !== null || changed || !facts.outside.has(key)) };
  return { teamId: team.id, sprint, weeks: facts.weeks.map(({ week, due }) => ({ week, due: due.toISOString() })), members: members.map(({ id, userId: who, name }) => ({ id, name, you: who === about.userId })), ...picks, publishing: await publishingOf(db, team.id, now) };
}

/** Whether someone can add an issue to the Backlog of their team here, for the button that leads there. Anywhere else that button opens GitHub's own form. */
export async function canAddIssue(db: Db, { userId, roles }: { userId: string; roles: readonly Role[] }, teamId: string, now: Date): Promise<boolean> {
  const team = await mineFor(db, userId, teamId, now, "ISSUE");
  return team !== undefined && (await isPublic(db, team.repoUrl)) && isFlagEnabled(db, "pick_work", { personId: userId, roles });
}
/** The form for one. Null where it can't be added here. */
export async function loadNewIssue(db: Db, userId: string, teamId: string, now: Date): Promise<NewIssuePage | null> {
  const about = await openBoard(db, userId, { teamId, sprint: 0 }, now, "ISSUE");
  if (!about?.facts.hasIssues || !(await isPublic(db, about.team.repoUrl))) return null;
  return { teamId, team: about.team.name, form: `https://github.com/${repoOf(about.team.repoUrl!)}/issues/new`, others: othersOf(about.facts, []) };
}

/** One change to the work on the plan. The steps are only about when, who and how big, for an issue that's on GitHub (pick.ts). */
export async function stepOnPick(db: Db, who: string, { teamId, sprint, step }: PickStep, now: Date): Promise<{ is: "pick"; page: PickPage } | Refused | null> {
  const about = await openBoard(db, who, { teamId, sprint }, now, "PICK");
  if (!about || !(await toPick(db, about, now))) return null;
  let { facts } = about;
  const result = await changeBoard(db, about, now, (board, by) => {
    facts = by;
    return takeStep(board, toStep(step, by), by);
  });
  if (!result || !("board" in result)) return result;
  const page = await toPick(db, { ...about, facts }, now);
  return page && { is: "pick", page };
}

/** Every word that a step would put on the board. */
const wordsOf = (step: Step): string => (step.is === "add" ? [step.title, step.done] : step.is === "edit" ? [step.title, step.text] : step.is === "accept" ? [step.answer ?? ""] : []).join("\n");

export async function stepOnBoard(db: Db, userId: string, { teamId, sprint, step }: { teamId: string; sprint: number; step: Step }, hasAi: boolean, now: Date): Promise<BoardAnswer | Refused | null> {
  // It never becomes a card, so nobody on the team reads it.
  if (soundsLikeTrouble(wordsOf(step))) return { is: "help", help: BRAINSTORM_HELP_NOTE };
  const team = await mine(db, userId, teamId, now);
  const about = team && (await loadAbout(db, team, userId, sprint, now));
  if (!about) return null;
  let { facts } = about;
  const result = await changeBoard(db, about, now, (board, by) => {
    facts = by;
    return takeStep(board, step, by);
  });
  if (!result || !("board" in result)) return result;
  return { is: "board", page: await toPage(db, { ...about, facts }, await showBoard(db, about), hasAi, now) };
}

/** Keeps the tokens of what the AI answered. When nothing came back, it doesn't count for the team. */
async function keepTokens(db: Db, id: string, answered: boolean, tokens: Tokens): Promise<void> {
  if (answered || tokens.tokensIn + tokens.tokensOut > 0) await db.brainstormAsk.update({ where: { id }, data: tokens });
  else await db.brainstormAsk.deleteMany({ where: { id } });
}

/** After someone wrote on a card, whether they may need a person. The card is saved by then, and nobody else hears of it. It has a daily limit of its own, so it takes none of the team's answers. */
export async function checkWritten(db: Db, router: AskRouter | null, userId: string, { teamId, wrote }: { teamId: string; wrote: string }, now: Date): Promise<BoardAnswer | null> {
  if (!(await mine(db, userId, teamId, now))) return null;
  if (!router) return { is: "off" };
  const id = await db.$transaction(async (tx) => {
    await lockFellow(tx, userId);
    await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${teamId} FOR NO KEY UPDATE`;
    return (await asksToday(tx, teamId, now, true)) >= CHECKS_A_DAY ? null : (await tx.brainstormAsk.create({ data: { teamId, forHelp: true, createdAt: now }, select: { id: true } })).id;
  });
  if (id === null) return { is: "out" };
  const { trouble, ...tokens } = await askTrouble(router, wrote);
  await keepTokens(db, id, trouble !== null, tokens);
  return trouble ? { is: "help", help: CARD_HELP_NOTE } : { is: "same" };
}

/** Asks the AI about an idea, or about the whole board. What it says goes on the team's list of suggestions. */
export async function askAboutBoard(db: Db, router: AskRouter | null, userId: string, { teamId, sprint, idea, answers }: AskedBoard, now: Date): Promise<BoardAnswer | Refused | null> {
  // Words we know don't go to the AI at all. It looks for the rest itself (askTrouble).
  if (soundsLikeTrouble(idea)) return { is: "help", help: BRAINSTORM_HELP_NOTE };
  const team = await mine(db, userId, teamId, now);
  const about = team && (await loadAbout(db, team, userId, sprint, now));
  if (!team || !about) return null;
  if (!router) return { is: "off" };
  const { facts } = about;
  const askId = await db.$transaction(async (tx) => {
    // Two at once can't take the last one. The account is locked before the team, as everywhere else, so two can't wait for each other.
    await lockFellow(tx, userId);
    await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${teamId} FOR NO KEY UPDATE`;
    const used = await asksToday(tx, teamId, now);
    if (!idea) {
      // By itself it looks once at each version of the board, after a pause, and never with the team's last answers.
      const row = await rowOf(tx, teamId, sprint);
      if (!row || row.reviewed >= row.version || now.getTime() - row.updatedAt.getTime() < PAUSE - 2_000 || ASKS_A_DAY - used <= KEPT_FOR_ASKING) return "read" as const;
      await tx.sprintBoard.update({ where: { teamId_sprint: { teamId, sprint } }, data: { reviewed: row.version, updatedAt: row.updatedAt } });
    }
    // A look by itself counts only for the team, so moving cards doesn't use up someone's own help with homework.
    if (used >= ASKS_A_DAY || (idea && !(await takeTry(tx, userId, now)))) return null;
    return { id: (await tx.brainstormAsk.create({ data: { teamId, createdAt: now }, select: { id: true } })).id };
  });
  if (askId === "read") return { is: "same" };
  if (askId === null) return { is: "out" };

  const { row, board } = await showBoard(db, about);
  const view = viewOf(board, facts);
  // Anyone can open an issue in a public repo, so the AI gets only the ones that someone on a team there opened. A new card is the team's own.
  const known = ({ key }: { key: string }) => key.startsWith("d") || facts.fromTeams.has(key);
  const asked = answers === undefined ? undefined : board.suggestions.find((one) => one.id === answers && one.kind === "question" && one.card === null);
  const words = asked?.kind === "question" ? `${asked.text} ${idea}` : idea;
  const question = askBoard(router, { project: team.project, northStar: team.northStar, idea: words, cards: view.cards.filter(known), others: othersOf(facts, view.cards).filter(known), weeks: facts.weeks.map(({ week }) => week), waiting: view.suggestions.map(({ text }) => text), people: about.members.length, planned: plannedOn(view.cards) });
  // Whether someone needs a person goes by their own words alone. What a teammate wrote on the board is never held against them.
  const [{ answer, ...tokens }, own] = await Promise.all([question, idea ? askTrouble(router, idea) : null]);
  if (own) addTokens(tokens, own);
  // It still counts as one of the person's tries, also when nothing came back.
  await keepTokens(db, askId.id, answer !== null || (own !== null && own.trouble !== null), tokens);
  if (own?.trouble) return { is: "help", help: BRAINSTORM_HELP_NOTE };
  if (!answer || own?.trouble === null) return { is: "no answer" };
  // That took a while, so the sprint can be over now, or they left the team.
  const fresh = await loadAbout(db, team, userId, sprint, now);
  if (!fresh) return null;
  let added = 0;
  let by = fresh.facts;
  const result = await changeBoard(db, fresh, now, (before, facts) => {
    by = facts;
    const next = suggest(asked ? { ...before, suggestions: before.suggestions.filter(({ id }) => id !== asked.id) } : before, answer, facts);
    ({ added } = next);
    return { board: next.board };
  }, row?.version ?? 0);
  if (!result || !("board" in result)) return result;
  return { is: "board", page: await toPage(db, { ...fresh, facts: by }, await showBoard(db, fresh), true, now), added };
}
