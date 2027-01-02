// Publish on a team's board (docs/brainstorm.md). Someone looks at a list first, which is saved with everything that would go out. The press sends exactly
// that list, one change a second, or nothing when the board changed. Who may is asked at the press and again before each change, and so is GitHub: whether
// the repo is still public, and whether an issue is still what they saw. No database lock is held while GitHub is asked. Server only.

import { randomBytes } from "node:crypto";

import type { Prisma } from "../../generated/prisma/client";
import { trackScope } from "../admin/audit-scopes";
import { writeAudit } from "../admin/write-audit";
import type { Db, Tx } from "../auth/store";
import { isFlagEnabled } from "../experiments/flags";
import { keepEvent, repoOf, teamsWith } from "../github/store";
import { weekOf } from "../github/events";
import { NotDone, SlowDown, Unclear, type OpenRepo, type Publisher, type RepoRef, type Saved } from "../github/write";
import { BRAINSTORM_HELP_NOTE } from "../homework/help-note";
import { lockFellow } from "../homework/hints";
import { soundsLikeTrouble } from "../homework/reply-rules";
import { startOfDayInNewYork } from "../homework/weeks";
import type { Role } from "../roles";
import { semesterNow } from "../semesters";
import { becomesIssue, readBoard, settle, spotOf, type Refused } from "./board";
import { carriedLabel, changedSince, isMade, makeList, newLabel, notTheirs, readItems, rowsOf, sameList, toLookAt, withoutWords, writeOf, type ChangeItem, type Item, type NewItem, type Published, type PublishList } from "./outgoing";
import { INSTRUCTOR, isLive, LIVE } from "../team-plan/live";
import { sizeOf } from "../team-plan/sizes";
import { picksToSend } from "./pick";
import { boardOf, type NewIssue } from "./new-issue";
import { OWN_REPO } from "./shared";
import { listTake, lookToTake, tookEnough, type TakeItem } from "./shared-service";
import { isHalfway, lockTake, moveIssue, settleTakes, unlockTake, type From } from "./take";
import { backlogElsewhere, boardAsItIs, isGoing, KEEP_DAYS, mineFor, movingNow, openBoard, takeBacklog, type About, type Team, type Way } from "./service";

/** For a whole team, from midnight to midnight in New York. */
export const CHANGES_A_DAY = 120;
export const LISTS_A_DAY = 60;
/** A page only looks by itself while there are more left than this, so a press always gets its list. */
export const KEPT_FOR_PRESSES = 20;
/** After this, a list is too old to press. */
export const GOOD_FOR = 15 * 60 * 1000;
/** For this long, the same title is the same issue. */
const SAME_TITLE_FOR = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A taken issue gets a label and a person, and loses the other team's label when there's one. Everything else is one change. */
const changesIn = (items: readonly Item[]) => items.reduce((sum, item) => sum + (item.is !== "take" ? 1 : item.from ? 2 + item.from.labels.length : 2), 0);

/** Whose press it is. The session has to be there until the last change. */
export type Presser = { userId: string; sessionId: string; roles: readonly Role[] };

const no = (message: string): Refused => ({ ok: false, gone: false, message });
const NOT_FINE = { private: "Your repo is private. Publish only works with a public one, because what's on the board would be easy to mix up with what the team keeps to itself. Open each card on GitHub instead.", moved: "GitHub doesn't have this repo under the name that's on your team. Ask your staff to change its address.", closed: "Your repo is archived, or its issues are turned off." } as const;
const ASKED_FOR_BREAK = "GitHub asked us to slow down. Wait a few minutes, then look at the list again.";
const ELSEWHERE = "Part of your Backlog is still with another sprint. Press Look again, and it comes along.";
const SAID_NOTHING = "GitHub didn't answer, or it said no. Nothing was changed. Try again in a moment.";

type Where = { repo: RepoRef; own: readonly string[]; others: readonly string[] };
/** The repo of this team, or why nothing can go there. */
async function whereTo(db: Db, team: Pick<Team, "id" | "repoUrl">, now: Date): Promise<Where | string> {
  if (!team.repoUrl) return "Your team has no repo on the platform yet.";
  const name = repoOf(team.repoUrl);
  const [repo, all] = await Promise.all([db.gitHubRepo.findUnique({ where: { fullName: name }, select: { id: true, installationId: true } }), teamsWith(db, [name])]);
  if (all.some(({ partner }) => partner)) return "A team with an EPL partner has this repo, and nothing is published there.";
  if (!repo) return "Your repo doesn't have CTP's GitHub app yet. Ask your staff.";
  const now_ = await db.team.findMany({ where: { id: { in: all.map(({ id }) => id) }, OR: [{ id: team.id }, { semester: semesterNow(now) }] }, select: { id: true, repoLabels: true } });
  const labelsOf = (some: typeof now_) => some.flatMap(({ repoLabels }) => repoLabels.map((label) => label.toLowerCase()));
  const [own, sharing] = [labelsOf(now_.filter(({ id }) => id === team.id)), now_.filter(({ id }) => id !== team.id)];
  const others = labelsOf(sharing);
  if (sharing.length > 0 && own.length === 0) return "Other teams have this repo too, and your team has no label of its own. Ask your staff to add one.";
  if (own.some((label) => others.includes(label))) return "Another team in this repo has the same label as yours. Ask your staff to change one.";
  return { repo: { id: repo.id, name, installationId: repo.installationId }, own, others };
}

const json = (items: readonly Item[]) => items as unknown as Prisma.InputJsonValue;

/** Keeps a new issue, and takes its card off the board at once, whichever sprint's board it's on by now. */
async function madeIssue(db: Db, teamId: string, repoId: string, card: string, { issue, event }: Saved): Promise<void> {
  if (event) await keepEvent(db, event);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${teamId} FOR NO KEY UPDATE`;
    for (const row of await tx.sprintBoard.findMany({ where: { teamId }, select: { sprint: true, board: true } })) {
      const before = readBoard(row.board);
      const board = becomesIssue(before, card, { key: `${repoId}#${issue.number}`, body: issue.body, sized: sizeOf(issue.labels) !== null });
      if (JSON.stringify(board) !== JSON.stringify(before)) await tx.sprintBoard.update({ where: { teamId_sprint: { teamId, sprint: row.sprint } }, data: { board: board as unknown as Prisma.InputJsonValue, version: { increment: 1 } } });
    }
  });
}

const isLost = (item: Item): item is NewItem => item.is === "new" && ["sending", "unknown"].includes(item.result.is);
/** Issues that were made, though GitHub's answer got lost, in any press since. Each has the mark that we saved before we asked for it. */
async function findLost(db: Db, repo: OpenRepo, teamId: string, repoId: string): Promise<void> {
  const [last, ...older] = (await db.boardPublish.findMany({ where: { teamId, repoId, startedAt: { not: null } }, orderBy: { startedAt: "desc" }, select: { id: true, items: true } })).map(({ id, items }) => ({ id, items: readItems(items) }));
  if (!last) return;
  for (const { id, items } of [last, ...older.filter((one) => one.items.some(isLost))]) {
    for (const item of items.filter(isLost)) {
      const found = await repo.withMark(item.mark);
      if (found) await madeIssue(db, teamId, repoId, item.card, found);
      item.result = found ? { is: "done", number: found.issue.number } : { is: "skipped" };
    }
    // Nobody is at it anymore, so its words go too, also when the press ended halfway.
    await db.boardPublish.update({ where: { id }, data: { items: json(withoutWords(items)) } });
  }
}

/** A list of a board is good for one version of it. The others are of one issue. */
const OF_BOARD: Way[] = ["BOARD", "PICK"];
const ofBoard = (way: Way) => OF_BOARD.includes(way);

/** Lists that nobody pressed go a day after the look. Every look of today stays until midnight in New York, so it's counted, also on the day in the fall that has 25 hours. */
export const unpressedUntil = (now: Date) => new Date(Math.min(startOfDayInNewYork(now).getTime(), now.getTime() - DAY_MS));

/** Saves a list for the press, and says what's in it. A team has one at a time, the last one that someone looked at. */
async function keepList(db: Db, { team, sprint, way, endsAt }: About, repo: RepoRef, found: Item[], { version, left, bodies, byItself = false }: { version: number; left: PublishList["left"]; /** What the issues say on GitHub now. */ bodies: ReadonlyMap<number, string>; byItself?: boolean }, now: Date): Promise<PublishList> {
  const nothing = found.length === 0;
  const { id, items } = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${team.id} FOR NO KEY UPDATE`;
    const unpressed = { teamId: team.id, startedAt: null };
    // Teammates who look at the same board see the same list, and it stays good for both of them.
    const before = ofBoard(way) && !nothing ? await tx.boardPublish.findMany({ where: { ...unpressed, sprint, way, version, repoId: repo.id }, orderBy: { createdAt: "desc" }, select: { id: true, items: true, createdAt: true } }) : [];
    const same = before.find((one) => sameList(readItems(one.items), found));
    // The words of every other one that nobody sent are gone with this look, whatever it was about (docs/privacy.md). It still counts for the day.
    await tx.boardPublish.updateMany({ where: { ...unpressed, ...(same && { id: { not: same.id } }) }, data: { items: [] } });
    await tx.boardPublish.deleteMany({ where: { OR: [{ ...unpressed, createdAt: { lt: unpressedUntil(now) }, ...(same && { id: { not: same.id } }) }, { endsAt: { lt: new Date(now.getTime() - KEEP_DAYS * DAY_MS) } }] } });
    // One that the page made by itself counts for the day, also without anything in it.
    if (nothing && !byItself) return { id: "", items: found };
    // The one that stays moves to now, so the empty one takes its place. Otherwise a list from before midnight would count twice today.
    const counted = same && same.createdAt < now ? same.createdAt : now;
    const { id: made } = await tx.boardPublish.create({ data: { teamId: team.id, sprint, way, repoId: repo.id, version, items: same ? [] : json(found), createdAt: counted, endsAt }, select: { id: true } });
    if (!same) return { id: nothing ? "" : made, items: found };
    // It was just compared with GitHub, so it's as good as a new one.
    if (same.createdAt < now) await tx.boardPublish.update({ where: { id: same.id }, data: { createdAt: now } });
    return { id: same.id, items: readItems(same.items) };
  });
  const people = [...new Set(items.flatMap((item) => { const who = item.is === "new" || item.is === "take" ? item.who : item.is === "change" ? item.set.who : null; return who?.accountId ? [who.name] : []; }))];
  return { is: "list", id, repo: repo.name, rows: rowsOf(items, sprint, `https://github.com/${repo.name}`, bodies), left, people };
}

/** The team made an open issue with this title a moment ago. */
async function sameIssue(db: Db | Tx, { repo, own }: Where, title: string, now: Date): Promise<string | null> {
  const same = await db.gitHubIssue.findFirst({ where: { repoId: repo.id, pull: false, closedAt: null, title, openedAt: { gte: new Date(now.getTime() - SAME_TITLE_FOR) }, ...(own.length > 0 && { labels: { hasSome: [...own] } }) }, select: { number: true } });
  return same && `It's on GitHub already, as #${same.number}.`;
}

/** Makes the list that someone looks at before they press: of the whole board, only of the work that's picked on the plan, or of one issue that's new or that they take. Nothing changes on GitHub. Null for someone who can't do that. */
export async function makePublish(db: Db, publisher: Publisher, userId: string, asked: { teamId: string; sprint: number }, now: Date, way: Way = "BOARD", /** What ISSUE and TAKE are about. */ { issue, take, byItself = false }: { /** The page looks, and nobody pressed anything for it. */ byItself?: boolean; issue?: NewIssue; take?: { number: number; /** Also one that another team has. */ fromTeams: boolean } } = {}): Promise<PublishList | Refused | null> {
  let about = await openBoard(db, userId, asked, now, way);
  if (!about) return null;
  const { team, sprint } = about;
  const where = await whereTo(db, team, now);
  if (typeof where === "string") return no(where);
  const today = { teamId: team.id, createdAt: { gte: startOfDayInNewYork(now) } };
  const [going, wait, lists, { _sum }] = await Promise.all([
    db.boardPublish.count({ where: { teamId: team.id, ...isGoing(now) } }),
    db.boardPublish.count({ where: { teamId: team.id, waitUntil: { gt: now } } }),
    db.boardPublish.count({ where: today }),
    // By the day it was sent, also when they looked at the list before midnight.
    db.boardPublish.aggregate({ where: { teamId: team.id, startedAt: today.createdAt }, _sum: { sent: true } }),
  ]);
  if (going > 0) return no("Someone on your team is publishing right now. Wait until that's done.");
  if (wait > 0) return no(ASKED_FOR_BREAK);
  if (lists >= LISTS_A_DAY || (_sum.sent ?? 0) >= CHANGES_A_DAY) return no("That's all your team can publish today. It works again tomorrow, and each card still opens on GitHub.");

  if (byItself && lists >= LISTS_A_DAY - KEPT_FOR_PRESSES) return no("Your team looked at this a lot today, so the page doesn't do it by itself anymore. Press Look again.");
  // A page that looks by itself changes no board. Two sprints can be open, and then their pages would take the Backlog from each other.
  if (byItself && (await backlogElsewhere(db, about))) return no(ELSEWHERE);

  let repo: OpenRepo | null = null;
  try {
    repo = await publisher.open(where.repo, false);
    const state = await repo.check();
    if (state !== "fine") return no(NOT_FINE[state]);
    await findLost(db, repo, team.id, where.repo.id);
    if (await isHalfway(db, team.id, where.repo.id, now)) {
      // That changes something on GitHub, so someone has to ask for it.
      if (byItself) return no("An issue is still on its way from one team to another. Press Look again, and that gets finished first.");
      const writes = await publisher.open(where.repo, true);
      try {
        await settleTakes(db, writes, team.id, where.repo.id, now);
      } finally {
        await writes.done();
      }
    }
    about = await openBoard(db, userId, asked, now, way);
    if (!about) return null;
    if (take !== undefined) {
      const item = await listTake(db, repo, about, take.number, now, take.fromTeams);
      return typeof item === "string" ? no(item) : await keepList(db, about, where.repo, [item], { version: 0, left: [], bodies: new Map() }, now);
    }
    const { facts } = about;
    if (issue) {
      // Their own connection can get lost during the press, and then they'd send the same words again.
      const same = await sameIssue(db, where, issue.title, now);
      if (same) return no(same);
    }
    if (issue?.waitsFor.some((by) => !facts.issues.some(({ key, open }) => key === by && open))) return no("One that it waits for isn't open anymore. Pick another one, or none.");
    // The list is of one saved board, so the Backlog has to be on it. A page that looks by itself doesn't put it there.
    const saved = issue ? { board: boardOf(issue), version: 0 } : byItself ? await boardAsItIs(db, about) : await takeBacklog(db, about, now);
    if (saved === "elsewhere") return no(ELSEWHERE);
    if (!saved) return no(way === "PICK" ? "There's nothing to change on GitHub." : "There's nothing on this board to publish.");
    const all = issue ? saved.board : settle(saved.board, facts);
    const board = way === "PICK" ? picksToSend(all, facts) : all;
    const issues = new Map<number, Awaited<ReturnType<OpenRepo["issue"]>> | null>();
    for (const number of toLookAt(board, facts)) issues.set(number, await repo.issue(number).catch((error: unknown) => { if (error instanceof NotDone && error.status !== undefined && error.status < 500) return null; throw error; }));
    const labels = await repo.labels();
    const milestones = (await repo.milestones()).flatMap(({ number, title }) => { const week = weekOf(title); return week === null ? [] : [{ number, week }]; });
    const made = makeList(board, facts, sprint, { own: where.own, others: where.others, repoId: where.repo.id, fixedLabels: where.repo.name === OWN_REPO, picks: way === "PICK", alone: way === "ISSUE" }, { issues, labels, milestones }, () => randomBytes(8).toString("hex"));
    // The word list looks at these words once more. Someone may need a person, and not an issue.
    const troubled = made.items.filter((item) => (item.is === "new" && soundsLikeTrouble(`${item.title}\n${item.body}`)) || (item.is === "change" && soundsLikeTrouble(`${item.set.title ?? ""}\n${item.set.add ?? ""}`)));
    const items = troubled.length === 0 ? made.items : made.items.filter((item) => !troubled.includes(item) && !(item.is === "link" && troubled.some((one) => "card" in one && one.card === item.card)));
    const left = [...made.left, ...troubled.map((item) => ({ title: "title" in item ? item.title : "", why: "Please look at its words again before others read them." }))];
    if (issue && left.length > 0) return no(left.map(({ why }) => why).join(" "));
    return await keepList(db, about, where.repo, items, { version: saved.version, left, bodies: new Map([...issues].flatMap(([number, one]) => (one ? [[number, one.body] as const] : []))), byItself }, now);
  } catch (error) {
    if (error instanceof SlowDown) return no(ASKED_FOR_BREAK);
    if (error instanceof NotDone || error instanceof Unclear) return no(SAID_NOTHING);
    throw error;
  } finally {
    await repo?.done();
  }
}

/** The list of one new issue for the Backlog. Words that say someone may need a person don't go anywhere, and only they get the note. */
export async function makeIssue(db: Db, publisher: Publisher, userId: string, issue: NewIssue, now: Date): Promise<PublishList | { is: "help"; help: string } | Refused | null> {
  if (soundsLikeTrouble(`${issue.title}\n${issue.done}`)) return { is: "help", help: BRAINSTORM_HELP_NOTE };
  return makePublish(db, publisher, userId, { teamId: issue.teamId, sprint: 0 }, now, "ISSUE", { issue });
}

/** Whether they can also take an issue that another team of their app has. */
export const takesFromTeams = (db: Db, { userId, roles }: Pick<Presser, "userId" | "roles">) => isFlagEnabled(db, "take_from_team", { personId: userId, roles });
/** The list of one issue that their team takes, for whoever asks. */
export const makeTake = async (db: Db, publisher: Publisher, who: Pick<Presser, "userId" | "roles">, { teamId, number }: { teamId: string; number: number }, now: Date) => makePublish(db, publisher, who.userId, { teamId, sprint: 0 }, now, "TAKE", { take: { number, fromTeams: await takesFromTeams(db, who) } });

const ENDED = { BOARD: "This board isn't open for you anymore.", PICK: "You can't change this sprint's work anymore.", ISSUE: "You can't add an issue for this team anymore.", TAKE: "You can't take an issue for this team anymore." } as const;
const ACTION = { BOARD: "team.board_published", PICK: "team.work_published", ISSUE: "team.issue_added", TAKE: "team.issue_taken" } as const;
/** Everything that has to hold for each single change. A string says what ended it. */
async function stillMay(db: Db, { userId, sessionId, roles }: Presser, teamId: string, sprint: number, way: Way, repo: RepoRef, now: Date): Promise<Where | string> {
  const [session, team, closed, on] = await Promise.all([
    db.session.count({ where: { id: sessionId, userId, expiresAt: { gt: now }, user: { status: "ACTIVE" } } }),
    mineFor(db, userId, teamId, now, way),
    db.teamSprint.count({ where: { teamId, sprint, closedAt: { not: null } } }),
    way === "BOARD" ? isFlagEnabled(db, "brainstorm", { personId: userId, roles }) : isFlagEnabled(db, "pick_work", { personId: userId, roles }),
  ]);
  if (session === 0) return "You signed out.";
  if (!team || !on || closed > 0) return ENDED[way];
  const where = await whereTo(db, team, now);
  if (typeof where === "string") return where;
  return where.repo.id === repo.id && where.repo.name === repo.name && where.repo.installationId === repo.installationId ? where : "Your team has another repo now.";
}

type Claimed = { about: About; where: Where; items: Item[]; beat: Date };
/** Takes the list for this press. Only one press gets it, and only while the board is the one that it was made of. */
async function claim(db: Db, who: Presser, id: string, now: Date): Promise<Claimed | Refused | null> {
  const row = await db.boardPublish.findUnique({ where: { id }, select: { teamId: true, sprint: true, way: true } });
  const about = row && (await openBoard(db, who.userId, row, now, row.way));
  if (!about) return null;
  const { team, sprint } = about;
  const asked = await whereTo(db, team, now);
  if (typeof asked === "string") return no(asked);
  const where = await stillMay(db, who, team.id, sprint, about.way, asked.repo, now);
  if (typeof where === "string") return no(where);
  return db.$transaction(async (tx): Promise<Claimed | Refused> => {
    await lockFellow(tx, who.userId);
    await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${team.id} FOR NO KEY UPDATE`;
    const list = await tx.boardPublish.findUnique({ where: { id } });
    const board = await tx.sprintBoard.findUnique({ where: { teamId_sprint: { teamId: team.id, sprint } }, select: { version: true } });
    if (!list || list.startedAt || list.repoId !== where.repo.id) return no("That list was used already, or someone made a new one. Look at the list again.");
    if ((await tx.boardPublish.count({ where: { teamId: team.id, OR: [isGoing(now), { waitUntil: { gt: now } }] } })) > 0) return no("Your team can't publish right now. Wait a few minutes, then look at the list again.");
    // A list of one issue is of no board, so it only gets too old.
    const alone = !ofBoard(about.way);
    if ((!alone && board?.version !== list.version) || now.getTime() - list.createdAt.getTime() > GOOD_FOR) return no(alone ? "You looked at this a while ago, so nothing was sent. Look at it again." : `${about.way === "PICK" ? "Someone picked something else" : "The board changed"} since you looked at the list, so nothing was sent. Look at it again.`);
    // Another one was still going when this look began, or someone pressed it since. What became of that one isn't in here, also when GitHub's answer got lost and the board is still the same.
    if (!alone && (await tx.boardPublish.count({ where: { teamId: team.id, way: { in: OF_BOARD }, beatAt: { gte: list.createdAt } } })) > 0) return no("Your team published since you looked at the list, so nothing was sent. Look at it again.");
    const items = readItems(list.items);
    // The class it was for can be gone since, and then no instructor has it on a list.
    if (about.facts.canLive !== true && items.some((item) => (item.is === "new" ? isLive(item.labels) : item.is === "change" && item.set.live === true))) return no("Live coding isn't there for your team anymore, so nothing was sent. Look at the list again.");
    // Two people can look at the same words, and one of them presses first.
    const made = about.way === "ISSUE" ? items.find((item) => item.is === "new") : undefined;
    const same = made && (await sameIssue(tx, where, made.title, now));
    if (same) return no(same);
    // GitHub's answer to another press can have got lost, and then nobody knows yet whether this issue is there. The next list looks for it first.
    if (made && (await tx.boardPublish.count({ where: { teamId: team.id, way: { not: "TAKE" }, beatAt: { gte: list.createdAt } } })) > 0) return no("Your team published since you looked at the list, so nothing was sent. Look at it again.");
    // It says who gets assigned, so nobody else presses it.
    const take = items.find((item) => item.is === "take");
    if (take && !about.members.some(({ id: member, userId }) => member === take.who.member && userId === who.userId)) return no("Someone else looked at that list. Look at the issue yourself first.");
    // Two of them can look at the same moment, before the last one of the day.
    const enough = take && (await tookEnough(tx, team.id, now));
    if (enough) return no(enough);
    const { _sum } = await tx.boardPublish.aggregate({ where: { teamId: team.id, startedAt: { gte: startOfDayInNewYork(now) } }, _sum: { sent: true } });
    if (items.length === 0) return no("That list was used already, or someone made a new one. Look at the list again.");
    if ((_sum.sent ?? 0) + changesIn(items) > CHANGES_A_DAY) return no("That's more than your team can still publish today. It works again tomorrow, and each card still opens on GitHub.");
    // One that said nothing for too long sends nothing anymore, also when it wakes up later.
    await tx.boardPublish.updateMany({ where: { teamId: team.id, startedAt: { not: null }, endedAt: null }, data: { endedAt: now } });
    await tx.boardPublish.update({ where: { id }, data: { startedAt: now, beatAt: now } });
    // Also one of a teammate who looked at the same moment.
    if (about.way !== "TAKE") await tx.boardPublish.updateMany({ where: { teamId: team.id, startedAt: null, way: { not: "TAKE" } }, data: { items: [] } });
    // Before the first change, so there's no change without it. What's in the issues isn't in it.
    const from = take?.from && (await tx.team.findUnique({ where: { id: take.from.id }, select: { name: true, track: true } }));
    const count = (is: Item["is"]) => items.filter((item) => item.is === is).length;
    await writeAudit(tx, { actorId: who.userId, action: ACTION[about.way], targetType: "team", targetId: team.id, metadata: { cohortId: team.cohortId, team: team.name, track: team.track, ...(!alone && { sprint }), repo: where.repo.name, ...(take ? { number: take.number, ...(from && { from: from.name }) } : { made: count("new"), changed: count("change"), linked: count("link") }) } }, from ? [trackScope(from.track)] : []);
    return { about, where, items, beat: now };
  });
}

/** Someone else goes on with this list, or it's gone. */
class Lost extends Error {}

/** Sends the list. `clock` and `wait` are for the tests. */
export async function runPublish(db: Db, publisher: Publisher, who: Presser, id: string, { clock = () => new Date(), wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) } = {}): Promise<Published | Refused | null> {
  const claimed = await claim(db, who, id, clock());
  if (!claimed || "ok" in claimed) return claimed;
  const { about, where: { repo: at }, items } = claimed;
  const { team, sprint, facts } = about;
  let { beat } = claimed;
  let sent = 0;
  let waitUntil: Date | null = null;
  let where = claimed.where;
  /** Saves where it is, and stops when another press took over. */
  async function save(data: object = {}) {
    const next = new Date(Math.max(clock().getTime(), beat.getTime() + 1));
    const { count } = await db.boardPublish.updateMany({ where: { id, beatAt: beat, endedAt: null }, data: { items: json(items), sent, beatAt: next, ...data } });
    if (count === 0) throw new Lost();
    beat = next;
  }

  const numbers = new Map<string, { number: number; id: number; url: string }>();
  const milestones = new Map<number, number>();
  const labels = new Set<string>();
  let repo: OpenRepo | null = null;

  let rested = true;
  /** A second after the change before. It comes before anything is looked up, so nobody's edit gets lost in that second. */
  async function rest() {
    if (!rested) await wait(1_000);
    rested = true;
  }
  /** Says that it's about to be sent. */
  async function sending(item: Item) {
    item.result = { is: "sending" };
    sent += 1;
    rested = false;
    await save();
  }
  const skip = (note: string): Item["result"] => ({ is: "skipped", note });
  const UNKNOWN: Item["result"] = { is: "unknown", note: "GitHub didn't say whether it did this. Look there before you try again." };
  const loginOf = async (person: NewItem["who"] | undefined): Promise<string | null> => {
    if (!person?.accountId) return null;
    const here = await db.teamMember.count({ where: { id: person.member, teamId: team.id, leftAt: null, user: { status: "ACTIVE", accounts: { some: { providerId: "github", accountId: person.accountId } } } } });
    return here > 0 ? repo!.login(person.accountId) : null;
  };
  const urlOf = (number: number) => `https://github.com/${at.name}/issues/${number}`;
  /** What GitHub's own answer says about who's on it. */
  const assigned = (person: NewItem["who"] | undefined, { issue }: Pick<Saved, "issue">) => !person?.accountId || issue.assignees.some((one) => one.id === person.accountId);
  const NOT_ASSIGNED = (person: NewItem["who"] | undefined) => `GitHub didn't assign ${person?.name}. They may not be in the repo yet.`;
  /** Where it is now, the way the board says it. The week is undefined when we don't know the milestone. */
  const placeOf = ({ issue }: Pick<Saved, "issue">): Now => ({ week: issue.milestone === null ? null : [...milestones].find(([, number]) => number === issue.milestone)?.[0], member: isLive(issue.labels) ? INSTRUCTOR : facts.members.find(({ gitHubIds }) => issue.assignees.some(({ id: on }) => gitHubIds.includes(on)))?.id ?? null });
  const lacks = (names: readonly string[]) => names.some((name) => !labels.has(name.toLowerCase()));

  async function makeNew(item: NewItem): Promise<Item["result"]> {
    const milestone = item.week === null ? null : milestones.get(item.week);
    if (milestone === undefined || lacks(item.labels)) return skip("Its milestone or one of its labels isn't in the repo.");
    const login = await loginOf(item.who);
    await sending(item);
    let saved: Saved | null;
    try {
      saved = await repo!.makeIssue({ title: item.title, body: item.body, labels: item.labels, milestone, assignees: login ? [login] : [] });
    } catch (error) {
      if (!(error instanceof Unclear)) throw error;
      await wait(2_000);
      saved = await repo!.withMark(item.mark).catch(() => null);
      if (!saved) return UNKNOWN;
    }
    const { number, id: issueId } = saved.issue;
    numbers.set(item.card, { number, id: issueId, url: urlOf(number) });
    await madeIssue(db, team.id, at.id, item.card, saved);
    return { is: "done", number, url: urlOf(number), ...(!assigned(item.who, saved) && { note: NOT_ASSIGNED(item.who) }) };
  }

  async function change(item: ChangeItem): Promise<Item["result"]> {
    const { set, number } = item;
    const login = await loginOf(set.who);
    if ((await movingNow(db, team.id, clock())).includes(item.card)) return skip("Another team is taking it right now.");
    // The last thing before the change, because the change writes over all of its labels, people or text.
    const now = await repo!.issue(number);
    const why = notTheirs(now, where.own, where.others);
    if (why) return skip(why);
    const different = changedSince(item.seen, now);
    if (different.length > 0) return skip(`Someone changed it on GitHub after you looked: ${different.join(", ")}. The board still has what you planned: ${rowsOf([item], sprint, "")[0]!.does.join(", ")}.`);
    if (typeof set.week === "number" && !milestones.has(set.week)) return skip("Its milestone isn't in the repo.");
    const write = writeOf(item, now, { sprint, milestone: typeof set.week === "number" ? milestones.get(set.week)! : null, login });
    if (write.labels && lacks([...(set.size ? [`size: ${set.size}`] : []), ...(set.carried !== undefined ? [carriedLabel(set.carried)] : []), ...(set.live ? [LIVE] : [])])) return skip("One of its labels isn't in the repo.");
    await sending(item);
    // What wasn't done in a week that's over stays undone for that week, wherever it goes now.
    const issue = facts.issues.find(({ key }) => key === item.card);
    // That's about the team's own work, and not about live coding.
    const from = issue?.week != null && issue.due !== null && issue.due <= clock() && !isLive(now.labels) && (set.week !== undefined || set.close || set.live) ? issue.week : null;
    const row = { repoId_number: { repoId: at.id, number } };
    const before = from === null ? null : await db.gitHubIssue.findUnique({ where: row, select: { leftWeeks: true } });
    if (before && !before.leftWeeks.includes(from!)) await db.gitHubIssue.update({ where: row, data: { leftWeeks: [...before.leftWeeks, from!] } });
    let saved: Saved;
    try {
      saved = await repo!.changeIssue(number, write);
    } catch (error) {
      if (!(error instanceof Unclear)) {
        if (before) await db.gitHubIssue.updateMany({ where: { repoId: at.id, number }, data: { leftWeeks: before.leftWeeks } });
        throw error;
      }
      await wait(2_000);
      const after = await repo!.lookAgain(number).catch(() => null);
      if (!after || !isMade(write, after.issue)) return UNKNOWN;
      // The board goes by what the platform knows of GitHub, so that comes first, as below.
      if (after.event) await keepEvent(db, after.event);
      await letGo(db, team.id, sprint, item, placeOf(after));
      return { is: "done", number, url: urlOf(number) };
    }
    if (saved.event) await keepEvent(db, saved.event);
    const there = assigned(set.who, saved);
    await letGo(db, team.id, sprint, item, placeOf(saved));
    return { is: "done", number, url: urlOf(number), ...(!there && { note: NOT_ASSIGNED(set.who) }) };
  }

  async function link(item: Extract<Item, { is: "link" }>): Promise<Item["result"]> {
    const moving = await movingNow(db, team.id, clock());
    const find = async (what: typeof item.on, isOwn: boolean) => {
      if ("card" in what) return numbers.get(what.card) ?? null;
      if (moving.includes(`${what.repoId}#${what.number}`)) return null;
      const issue = what.repoId === at.id ? await repo!.issue(what.number) : isOwn ? null : await repo!.issueIn({ id: what.repoId, name: what.repo }, what.number);
      if (!issue || issue.pull || issue.state !== "open" || (isOwn && notTheirs(issue, where.own, where.others))) return null;
      return { number: issue.number, id: issue.id, url: urlOf(issue.number) };
    };
    const [on, by] = [await find(item.on, true), await find(item.by, false)];
    if (!on || !by) return skip("One of the two issues isn't open on GitHub, or isn't one we can use.");
    await sending(item);
    try {
      await repo!.block(on.number, by.id);
    } catch (error) {
      if (error instanceof NotDone) return skip("GitHub didn't take it. Open the issue there and use “Mark as blocked by”.");
      if (!(error instanceof Unclear)) throw error;
      await wait(2_000);
      if (!(await repo!.blockers(on.number).catch((): number[] => [])).includes(by.id)) return UNKNOWN;
    }
    const byIn = "card" in item.by ? at.id : item.by.repoId;
    await keepEvent(db, { of: "repo", installationId: at.installationId, repo: { id: at.id, full_name: at.name }, change: { is: "block", on: true, blocked: { repoId: at.id, number: on.number }, by: { repoId: byIn, number: by.number } } });
    return { is: "done", number: on.number, url: on.url };
  }

  /** Staff can give the team another label after someone looked at the list. */
  const isOurs = ({ label }: TakeItem, { own }: Where) => own.includes(label.toLowerCase());
  /** Everything that has to hold for each step. */
  const mayTake = async (item: TakeItem) => {
    const may = await stillMay(db, who, team.id, sprint, about.way, at, clock());
    return typeof may !== "string" && isOurs(item, may) && (item.from === null || (await takesFromTeams(db, who))) && (await repo!.check()) === "fine";
  };
  /** An issue that another team of the app has (take.ts), and then one person. */
  async function move(item: TakeItem & { from: From }): Promise<Item["result"]> {
    if (!(await takesFromTeams(db, who))) return skip("That's switched off here now. Talk to that team.");
    if (lacks([item.label])) return skip("Your team's label isn't in the repo anymore.");
    const moved = await moveIssue(db, repo!, team, item, { rest, sending: () => sending(item), wait: () => wait(2_000), now: clock, may: () => mayTake(item) });
    if (moved.is === "took") return { is: "done", number: item.number, url: urlOf(item.number), ...(await giveTo(item)) };
    if (moved.slow !== undefined) waitUntil = new Date(clock().getTime() + moved.slow);
    await seeAgain(item.number);
    return moved.is === "not" ? skip(moved.note) : { is: "unknown", number: item.number, url: urlOf(item.number), note: moved.note };
  }
  /** Nothing on it is replaced. One that no team has gets the team's label, and then one person. */
  async function take(item: TakeItem): Promise<Item["result"]> {
    const { from } = item;
    if (!isOurs(item, where)) return skip("Your team has another label now. Look at it again.");
    if (from) return move({ ...item, from });
    const lock = await lockTake(db, at.id, item.number, team.id, clock());
    if (!lock) return skip("Another team is taking it right now. Look again in two minutes.");
    try {
      const found = await lookToTake(db, repo!, team, item.number, clock(), false);
      if (typeof found === "string") return skip(found);
      if (lacks([item.label])) return skip("Your team's label isn't in the repo anymore.");
      await sending(item);
      const all = await repo!.addLabel(item.number, item.label).catch(async (error: unknown) => {
        if (!(error instanceof Unclear)) throw error;
        await wait(2_000);
        const there = (await repo!.issue(item.number).catch(() => null))?.labels;
        return there?.includes(item.label) ? there : null;
      });
      if (!all) return UNKNOWN;
      const url = urlOf(item.number);
      const { own } = where;
      if (all.some((label) => found.sharing.taken.includes(label.toLowerCase()) && !own.includes(label.toLowerCase()))) {
        await seeAgain(item.number);
        return { is: "unknown", number: item.number, url, note: "Another team's label went on it at the same time, so it has both now, and nobody was assigned. Talk to them, and take one label off on GitHub." };
      }
      return { is: "done", number: item.number, url, ...(await giveTo(item)) };
    } finally {
      await unlockTake(db, lock);
    }
  }
  /** It's the team's by now, so nothing here takes that back. */
  async function giveTo(item: TakeItem): Promise<{ note?: string }> {
    const NOT_THERE = "It's your team's now, and GitHub shows nobody on it. Assign yourself there.";
    try {
      await rest();
      const login = (await mayTake(item)) ? await loginOf(item.who) : null;
      if (!login) {
        await seeAgain(item.number);
        return item.who.accountId === null ? {} : { note: NOT_THERE };
      }
      await sending(item);
      const saved = await repo!.assign(item.number, login).catch(async (error: unknown) => {
        if (!(error instanceof Unclear)) throw error;
        await wait(2_000);
        return repo!.look(item.number);
      });
      if (saved.event) await keepEvent(db, saved.event);
      return assigned(item.who, saved) ? {} : { note: NOT_THERE };
    } catch (error) {
      if (error instanceof SlowDown) waitUntil = new Date(clock().getTime() + error.ms);
      else if (!(error instanceof NotDone) && !(error instanceof Unclear)) throw error;
      await seeAgain(item.number);
      return { note: NOT_THERE };
    }
  }
  /** What GitHub has now, so the pages have it too. An event brings it later when this doesn't work. */
  async function seeAgain(number: number) {
    const saved = await repo!.look(number).catch(() => null);
    if (saved?.event) await keepEvent(db, saved.event);
  }

  async function one(item: Item): Promise<Item["result"]> {
    switch (item.is) {
      case "label": {
        const label = newLabel(item.name);
        if (labels.has(item.name)) return { is: "done" };
        if (!label) return skip("Publish doesn't make this label.");
        await sending(item);
        await repo!.makeLabel(label).catch(async (error: unknown) => { if (!(error instanceof Unclear) || !(await repo!.labels()).some((name) => name.toLowerCase() === item.name)) throw error; });
        labels.add(item.name);
        return { is: "done" };
      }
      case "milestone": {
        if (milestones.has(item.week)) return { is: "done" };
        await sending(item);
        const number = await repo!.makeMilestone(`Week ${item.week}`).catch(async (error: unknown) => { const there = error instanceof Unclear ? (await repo!.milestones()).find(({ title }) => weekOf(title) === item.week) : undefined; if (!there) throw error; return there.number; });
        milestones.set(item.week, number);
        return { is: "done" };
      }
      case "new": return makeNew(item);
      case "change": return change(item);
      case "link": return link(item);
      case "take": return take(item);
    }
  }

  /** Why the rest isn't sent. */
  let ended: string | null = null;
  try {
    repo = await publisher.open(at, true);
    for (const name of await repo.labels()) labels.add(name.toLowerCase());
    await save();
    // An open one comes first when a week has two.
    for (const { number, title } of (await repo.milestones()).sort((a, b) => Number(b.state === "open") - Number(a.state === "open"))) { const week = weekOf(title); if (week !== null && !milestones.has(week)) milestones.set(week, number); }
    await save();
    for (const item of items) {
      await rest();
      const may = await stillMay(db, who, team.id, sprint, about.way, at, clock());
      if (typeof may === "string") { ended = may; break; }
      where = may;
      const state = await repo.check();
      if (state !== "fine") { ended = NOT_FINE[state]; break; }
      try {
        item.result = await one(item);
      } catch (error) {
        if (error instanceof NotDone) item.result = skip("GitHub said no, or didn't answer. Nothing was changed.");
        else if (error instanceof Unclear) item.result = UNKNOWN;
        else throw error;
      }
      await save();
    }
  } catch (error) {
    if (error instanceof SlowDown) [ended, waitUntil] = [ASKED_FOR_BREAK, new Date(clock().getTime() + error.ms)];
    else if (error instanceof NotDone || error instanceof Unclear) ended = SAID_NOTHING;
    else if (error instanceof Lost) ended = "Another press went on with this.";
    else throw error;
  } finally {
    await repo?.done();
  }
  for (const item of items) if (item.result.is === "waiting" || (item.result.is === "sending" && waitUntil)) item.result = skip(ended ?? SAID_NOTHING);
  const rows = rowsOf(items, sprint, `https://github.com/${at.name}`);
  await db.boardPublish.updateMany({ where: { id, beatAt: beat, endedAt: null }, data: { items: json(withoutWords(items)), sent, endedAt: clock(), waitUntil } });
  return { is: "published", rows };
}

type Now = { week: number | null | undefined; member: string | null };
/** Takes what GitHub has now off the board, unless someone changed that part meanwhile. */
async function letGo(db: Db, teamId: string, sprint: number, { card, set }: ChangeItem, now: Now): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${teamId} FOR NO KEY UPDATE`;
    const where = { teamId_sprint: { teamId, sprint } };
    const row = await tx.sprintBoard.findUnique({ where, select: { board: true } });
    const board = row && readBoard(row.board);
    const had = board?.changes[card];
    if (!board || !had) return;
    const { title, size, place, add, close, ...rest } = had;
    const at = spotOf(place ?? null);
    const samePlace = place === undefined || ((at?.week ?? null) === now.week && (at?.member ?? null) === now.member);
    const left = { ...rest, ...(title !== undefined && title !== set.title && { title }), ...(size !== undefined && size !== set.size && { size }), ...(!samePlace && { place }), ...(add !== undefined && add !== set.add && { add }), ...(close && !set.close && { close }) };
    await tx.sprintBoard.update({ where, data: { board: { ...board, changes: { ...board.changes, [card]: left } } as unknown as Prisma.InputJsonValue, version: { increment: 1 } } });
  });
}
