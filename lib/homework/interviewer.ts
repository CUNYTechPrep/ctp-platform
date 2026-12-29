// The interviewer: a typed chat on one problem (docs/homework.md). The server
// decides what may come next. Haiku only writes the words, and there's something
// an instructor wrote for every time it can't. What was said stays in the
// fellow's browser. The platform keeps what happened, and none of the words.
//
// A TA or an instructor can talk with it too, in a chat of their own. It works from
// the problem alone: no fellow's work, and no chat but theirs, is read for it.

import { createHash } from "node:crypto";

import type { AskRouter } from "../ai/classroom-router";
import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { RUNNER_LANGUAGES } from "../runner/protocol";
import type { HomeworkPlace } from "./access";
import { outOfTries, takeTry } from "./ai-tries";
import { askInterviewer } from "./ask-interviewer";
import type { Diagram } from "./diagram";
import { ownType, type DiagramType } from "./diagram-types";
import { canStillChange, openTo, outIn } from "./fellow";
import { codeQuestions, FOLLOW_UP_NOTES, hasFollowUps, ownCode } from "./follow-ups";
import { giveHint, hintBlock, lockFellow } from "./hints";
import { CLOSING_QUESTIONS, isTheirs, MAX_MESSAGE_CHARS, MESSAGES_A_DAY, MESSAGES_A_PROBLEM, type ChatLine, type Interview, WHICH_DIAGRAM, WILL_DRAW, type KeptWords, type Say } from "./interview-state";
import { loadOut } from "./out";
import { toQuestions } from "./questions";
import { saysSomething, soundsLikeTrouble } from "./reply-rules";
import { readStaffNotes, type StaffNotes } from "./staff-notes";
import { dueAt, startOfDayInNewYork } from "./weeks";
import { describeTests, markCode, type TestRun } from "./test-run";
import { byLanguage, isUntouched, toWork, workHash, workSelect, type Starters, type Work } from "./work";

type Who = { place: HomeworkPlace; userId: string; itemId: string; now: Date; /** A TA or an instructor, who has no work here. */ looking?: boolean };

/** A second tab waits this long for the first one's reply. After that the reply was lost, and they can go on. */
const REPLY_WITHIN_MS = 60_000;

const NO_GOOD_REPLY = "I can't put that one well. Pick what makes sense to you, and tell me why.";
const NOT_RUN = "They haven't run the tests on the code they have now.";
const PRESSED = { STUCK: "I'm stuck.", DONE: "I'm done." };
/** Comes after their answer to the last closing question. It's always this, so it can't say anything about how they did. */
const WRAP_UP = "That's both of my questions. Thanks for talking it through. Look over your work once more, and turn it in when you're ready.";

const rowSelect = { position: true, kind: true, tier: true, opensHint: true, replyHash: true, createdAt: true } as const satisfies Prisma.ChatMessageSelect;
type Row = Prisma.ChatMessageGetPayload<{ select: typeof rowSelect }>;

type Chat = {
  versionId: string;
  prompt: string;
  map: Diagram | null;
  notes: StaffNotes;
  work: Work;
  hash: string;
  submissionId: string | null;
  given: { tier: number; text: string; source: "HAIKU" | "WRITTEN"; workHash: string }[];
  lines: Row[];
  untouched: boolean;
  closed: boolean;
  /** The names of its tests, in order. Fellows see them too. */
  tests: string[];
  /** What the code box starts with. Until they save something, that's the code they have. */
  starters: Starters;
  /** A set of questions that's turned in. It gets the two closing questions and nothing else. */
  followUps: boolean;
  /** What they draw, on a design problem. */
  draws: DiagramType | null;
  today: number;
};

const versionText = { id: true, prompt: true, appMap: true, questions: true, starters: { select: { language: true, code: true } }, testCases: { orderBy: { position: "asc" }, select: { name: true } } } as const satisfies Prisma.HomeworkVersionSelect;

/** What counts toward the messages of a day, here and on the page that shows the limits. */
export const messagesOfToday = (userId: string, looking: boolean, now: Date) => ({ userId, looking, kind: { in: ["MESSAGE" as const, "STUCK" as const, "DONE" as const] }, createdAt: { gte: startOfDayInNewYork(now) } });
const messagesToday = (db: Pick<Db, "chatMessage">, userId: string, looking: boolean, now: Date) => db.chatMessage.count({ where: messagesOfToday(userId, looking, now) });

async function readChat(db: Db, { place, userId, itemId, now, looking = false }: Who): Promise<Chat | null> {
  const out = await loadOut(db, place, now, { id: itemId });
  const item = await db.homeworkItem.findFirst({
    where: { AND: [looking ? outIn(place, out) : openTo(place, userId, out), { id: itemId }] },
    select: {
      kind: true,
      quiz: true,
      diagrams: true,
      week: true,
      submissions: { where: { userId }, select: { id: true, status: true, ...workSelect, hints: { orderBy: { tier: "asc" }, select: { tier: true, text: true, source: true, workHash: true } }, version: { select: { ...versionText, interviewerOn: true } } } },
      chat: { where: { userId, looking }, orderBy: { position: "asc" }, select: rowSelect },
    },
  });
  if (!item) return null;
  const submission = looking ? null : (item.submissions[0] ?? null);
  const newest = out.get(itemId)?.newest ?? submission?.version;
  if (!newest || (!newest.interviewerOn && (looking || item.kind !== "QUESTIONS"))) return null;
  const version = submission?.version ?? (await db.homeworkVersion.findUniqueOrThrow({ where: { id: newest.id }, select: versionText }));
  const questions = toQuestions(version.questions);
  const followUps = hasFollowUps(item, questions);
  const [staffNotes, classes, today, noTries] = await Promise.all([
    readStaffNotes(db, version.id),
    db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } }),
    messagesToday(db, userId, looking, now),
    outOfTries(db, userId, now),
  ]);
  const notes = followUps ? FOLLOW_UP_NOTES : staffNotes;
  // A version from before the interviewer was turned on has nothing for it to work from.
  if (!notes?.interview || (item.kind === "QUESTIONS" && !followUps)) return null;
  const answers = toWork(submission, item.diagrams);
  // Only the code in it. What they picked stays out, so nothing can be said about it.
  const work = followUps ? { ...answers, replies: {}, body: ownCode(questions, answers.replies) } : answers;
  return {
    versionId: version.id,
    prompt: followUps ? codeQuestions(questions) : version.prompt,
    map: version.appMap as Diagram | null,
    notes,
    work,
    hash: workHash(work),
    submissionId: submission?.id ?? null,
    given: submission?.hints ?? [],
    lines: item.chat,
    untouched: followUps ? submission?.status !== "SUBMITTED" || work.body === "" : submission === null || isUntouched(item, work, byLanguage(version.starters)),
    followUps,
    // Nothing they say changes their answers, so there's no end to it.
    closed: !followUps && !canStillChange(submission?.status ?? null, dueAt(classes, item.week), now),
    tests: version.testCases.map(({ name }) => name),
    starters: byLanguage(version.starters),
    draws: ownType(item.diagrams),
    // Out of tries is the end of the day too.
    today: noTries ? Math.max(today, MESSAGES_A_DAY) : today,
  };
}

/**
 * How the tests went, in words. They ran in the fellow's browser, so it only
 * says how each one went. The names come from the problem. Null when there are
 * no tests, or nobody has work here. A run of other code doesn't count.
 */
function testsNow({ tests, versionId, work, starters }: Chat, run: TestRun | undefined, looking: boolean): string | null {
  if (tests.length === 0 || looking) return null;
  const marks = RUNNER_LANGUAGES.filter((language) => (work.language ?? language) === language).map((language) => markCode(language, work.drafts[language] ?? starters[language] ?? ""));
  const now = run && run.versionId === versionId && run.outcomes.length === tests.length && marks.includes(run.codeMark);
  return now ? describeTests(tests.map((name, index) => ({ name, outcome: run.outcomes[index]! }))) : NOT_RUN;
}

/** A hint they were given that isn't in the chat, because the reply was lost on its way. It comes before any new one. */
const lostHint = ({ given, lines }: Chat) => given.find(({ tier }) => !lines.some((line) => line.kind === "HINT" && line.tier === tier)) ?? null;

/** The closing questions, and then the line that ends the interview. A chat from when it gave feedback is over too. */
const closings = ({ lines }: Chat) => (lines.some(({ kind }) => kind === "FEEDBACK") ? CLOSING_QUESTIONS + 1 : lines.filter(({ kind }) => kind === "CLOSING").length);

const fingerprint = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * The chat so far, for Haiku. The words come back from the fellow's browser,
 * where anyone can change them. So what was said and when goes by our rows, and a
 * reply only counts with the words it had. A line the browser lost is left out,
 * together with the one it belongs to.
 */
function soFar({ lines, given }: Chat, kept: KeptWords[]): ChatLine[] {
  const words = new Map(kept.map(({ position, text }) => [position, text]));
  const changes = new Map(kept.map(({ position, changed }) => [position, changed]));
  const wordsOf = ({ position, kind, tier, replyHash }: Row): string | undefined => {
    if (kind === "STUCK" || kind === "DONE") return PRESSED[kind];
    if (kind === "HINT") return given.find((hint) => hint.tier === tier)?.text;
    const text = words.get(position);
    const fits = text !== undefined && (kind === "MESSAGE" ? text.length <= MAX_MESSAGE_CHARS : fingerprint(text) === replyHash);
    return fits ? text : undefined;
  };
  return lines.flatMap((reply, index) => {
    const theirs = lines[index - 1];
    if (isTheirs(reply.kind)) return [];
    if (!theirs || !isTheirs(theirs.kind)) {
      // Their press got lost, and the hint still counts, so it shows.
      // The second of two written closing questions comes right after the first.
      const text = reply.kind === "HINT" || reply.kind === "CLOSING" ? wordsOf(reply) : undefined;
      return text ? [{ position: reply.position, kind: reply.kind, text, tier: reply.tier }] : [];
    }
    const pair = [theirs, reply].flatMap((row) => {
      const text = wordsOf(row);
      const changed = isTheirs(row.kind) ? changes.get(row.position) : undefined;
      return text ? [{ position: row.position, kind: row.kind, text, tier: row.tier, ...(changed?.length ? { changed } : {}) }] : [];
    });
    return pair.length === 2 ? pair : [];
  });
}

function toInterview(chat: Chat, canAsk: boolean): Interview {
  const { lines, given, notes, untouched, closed } = chat;
  const messages = lines.filter(({ kind }) => isTheirs(kind)).length;
  const out = !canAsk ? "off" : messages >= MESSAGES_A_PROBLEM ? "problem-limit" : chat.today >= MESSAGES_A_DAY ? "day-limit" : null;
  const asked = closings(chat);
  const lastHint = lines.map(({ kind }) => kind).lastIndexOf("HINT");
  const toldUs = lines.slice(lastHint + 1).some(({ opensHint }) => opensHint);
  return {
    // Hints are saved anyway, so they're there in any browser.
    hints: soFar(chat, []),
    sent: lines.filter(({ kind }) => kind === "MESSAGE").length,
    out,
    common: out ? notes.interview!.facts : null,
    stuck: chat.followUps ? "closed" : !closed && lostHint(chat) ? null : hintBlock({ given: given.length, lastHash: toldUs ? null : (given.at(-1)?.workHash ?? null), hash: chat.hash, untouched, today: 0, closed }),
    done: asked > CLOSING_QUESTIONS || (asked === CLOSING_QUESTIONS && out !== null) ? "finished" : asked > 0 && out === null ? "answer" : untouched ? "empty" : null,
    closed,
  };
}

/** Where the chat stands. Null when this problem has no interviewer, or isn't theirs to see. */
export async function loadInterview(db: Db, who: Who, canAsk: boolean): Promise<Interview | null> {
  const chat = await readChat(db, who);
  return chat && toInterview(chat, canAsk);
}

export type TalkResult =
  /** `said` has their line and the reply, for the browser to keep. It's empty when there was nothing new. */
  | { result: "ok"; interview: Interview; said: ChatLine[]; /** There's something in their message to draw, and the page asks for that next. */ draw?: boolean; /** In which of their diagrams, from 1. */ diagram?: number }
  /** The chat is closed or a limit is reached, maybe from another tab. Their message wasn't taken. */
  | { result: "not-taken"; interview: Interview }
  /** They may be in danger. Nothing is saved, here or in their browser, and the page shows where to get help. */
  | { result: "trouble"; interview: Interview }
  /** Haiku couldn't answer. Their message doesn't count, so they can send it again, and read the common questions meanwhile. */
  | { result: "unavailable"; interview: Interview }
  /** Another tab is still waiting for a reply. */
  | { result: "busy" }
  | { result: "missing" };

/** `more` is what comes right after it, in the same answer. */
type Reply = { kind: "ANSWER" | "QUESTION" | "HINT" | "CLOSING"; text: string; source: "HAIKU" | "WRITTEN"; tier?: number; notCovered?: boolean; tokensIn?: number; tokensOut?: number; tokensCached?: number | null; tokensStored?: number | null; draw?: boolean; diagram?: number; more?: Reply[] };

export async function talk(db: Db, who: Who, say: Say, router: AskRouter | null, kept: KeptWords[]): Promise<TalkResult> {
  const chat = await readChat(db, who);
  if (!chat) return { result: "missing" };
  const interview = toInterview(chat, router !== null);
  const nothingNew = interview.closed || (say.action === "message" ? (interview.out ?? (chat.followUps && interview.done !== "answer" ? "no-question" : null)) : say.action === "stuck" ? interview.stuck : interview.done) !== null;
  if (say.action === "message" && soundsLikeTrouble(say.text)) return { result: "trouble", interview };
  if (nothingNew) return say.action === "message" ? { result: "not-taken", interview } : { result: "ok", interview, said: [] };

  const { itemId, userId, now, looking = false } = who;
  const last = chat.lines.at(-1);
  if (last && isTheirs(last.kind) && now.getTime() - last.createdAt.getTime() < REPLY_WITHIN_MS) return { result: "busy" };

  // Their line goes in first. It holds the place, so a double click can't ask twice.
  const position = (last?.position ?? 0) + 1;
  const theirs = say.action === "message" ? { kind: "MESSAGE" as const, text: say.text.trim() } : say.action === "stuck" ? { kind: "STUCK" as const, text: PRESSED.STUCK } : { kind: "DONE" as const, text: PRESSED.DONE };
  const { placed, spent, mayAsk } = await db.$transaction(async (tx) => {
    // One at a time for each fellow, so two problems at once can't go over the daily limit.
    await lockFellow(tx, userId);
    const spent = (await messagesToday(tx, userId, looking, now)) >= MESSAGES_A_DAY || (router !== null && (await outOfTries(tx, userId, now)));
    if (spent && say.action === "message") return { placed: false, spent, mayAsk: false };
    const line = { itemId, userId, looking, position, kind: theirs.kind, opensHint: say.action === "message" && saysSomething(say.text), createdAt: now };
    const placed = (await tx.chatMessage.createMany({ data: [line], skipDuplicates: true })).count === 1;
    // Past the limits the buttons still work, with what an instructor wrote.
    const asks = placed && router !== null && interview.out === null && !spent;
    // The try stays taken, also when the line is taken back.
    return { placed, spent, mayAsk: asks && (await takeTry(tx, userId, now)) };
  });
  if (spent && say.action === "message") return { result: "not-taken", interview: toInterview({ ...chat, today: MESSAGES_A_DAY }, router !== null) };
  if (!placed) return { result: "busy" };
  const takeBack = () => db.chatMessage.deleteMany({ where: { itemId, userId, looking, position } });

  const usable = mayAsk ? router : null;
  let reply: Reply | "trouble" | "unavailable";
  try {
    reply = theirs.kind === "STUCK" ? await hintReply(db, chat, usable, who) : await chatReply(chat, usable, theirs, soFar(chat, kept), looking, { changed: say.changed, tests: testsNow(chat, say.testRun, looking), ...(say.action === "message" ? { notPutIn: say.notPutIn, openDiagram: say.openDiagram } : {}) });
    // Another tab went on after waiting a minute, so there's no place left for this reply. A hint comes back the next time they ask.
    if (typeof reply !== "string" && !(await saveReply(db, { itemId, userId, looking, position: position + 1, now }, reply))) reply = "unavailable";
  } catch (error) {
    await takeBack();
    throw error;
  }
  if (typeof reply === "string") {
    await takeBack();
    // Another tab may have gone on meanwhile, so this is read again.
    const now = (await loadInterview(db, who, router !== null)) ?? interview;
    return { result: reply, interview: reply === "unavailable" ? { ...now, common: chat.notes.interview!.facts } : now };
  }
  const said: ChatLine[] = [
    { position, ...theirs, tier: null },
    ...[reply, ...(reply.more ?? [])].map(({ kind, text, tier }, index) => ({ position: position + 1 + index, kind, text, tier: tier ?? null })),
  ];
  return { result: "ok", interview: (await loadInterview(db, who, router !== null))!, said, ...(reply.draw ? { draw: true, diagram: reply.diagram ?? 1 } : {}) };
}

/** False when another tab has taken the reply's place. */
async function saveReply(db: Db, { now, position, ...place }: { itemId: string; userId: string; looking: boolean; position: number; now: Date }, { more = [], ...first }: Reply): Promise<boolean> {
  const line = ({ text, draw: _draw, diagram: _diagram, ...reply }: Omit<Reply, "more">, index: number) => ({ ...place, ...reply, position: position + index, replyHash: fingerprint(text), createdAt: new Date(Math.max(Date.now(), now.getTime())) });
  if ((await db.chatMessage.createMany({ data: [line(first, 0)], skipDuplicates: true })).count === 0) return false;
  // They come after it, so nobody else can want their place yet.
  if (more.length > 0) await db.chatMessage.createMany({ data: more.map((reply, index) => line(reply, index + 1)) });
  return true;
}

async function hintReply(db: Db, chat: Chat, router: AskRouter | null, { userId, now }: Who): Promise<Reply> {
  const lost = lostHint(chat);
  if (lost) return { kind: "HINT", tier: lost.tier, text: lost.text, source: lost.source };
  const { prompt, map, notes, work, hash, given } = chat;
  const question = { tier: given.length + 1, notes, prompt, map, work, earlier: given.map(({ text }) => text) };
  // A hint button in another tab may have given the same one. No daily limit here, so it can't be null.
  const { tier, text, source, tokensIn, tokensOut, tokensCached, tokensStored } = (await giveHint(db, router, question, { userId, submissionId: chat.submissionId!, workHash: hash, now, dailyLimit: false }))!;
  return { kind: "HINT", tier, text, source, tokensIn, tokensOut, tokensCached, tokensStored };
}

async function chatReply(chat: Chat, router: AskRouter | null, now: { kind: "MESSAGE" | "DONE"; text: string }, before: ChatLine[], looking: boolean, seen: { changed?: string[]; tests: string | null; notPutIn?: string[]; openDiagram?: number }): Promise<Reply | "trouble" | "unavailable"> {
  const asked = closings(chat);
  // One press of "I'm done" is enough: the second question comes after their answer to the first, and the end after their answer to that.
  const answering = now.kind === "MESSAGE" && asked > 0 && asked <= CLOSING_QUESTIONS ? (asked < CLOSING_QUESTIONS ? "first" : "last") : null;
  const questions = chat.notes.interview!.closingQuestions.slice(asked, CLOSING_QUESTIONS).map((text): Reply => ({ kind: "CLOSING", text, source: "WRITTEN" }));
  const written = (tokens = {}): Reply => (now.kind === "DONE" || answering === "first" ? { ...questions[0]!, ...tokens } : { kind: "ANSWER", text: NO_GOOD_REPLY, source: "WRITTEN", ...tokens });
  // They can't type an answer now, so a press gives both.
  if (!router) return now.kind === "DONE" ? { ...questions[0]!, more: questions.slice(1) } : written();

  const closing = now.kind === "DONE" || chat.lines.some(({ kind }) => kind === "DONE");
  const answer = await askInterviewer(router, {
    ...chat,
    lines: before,
    now,
    closing,
    answering,
    looking,
    ...seen,
    allowed: now.kind === "DONE" ? ["CLOSING"] : answering === "first" ? ["CLOSING", "ANSWER"] : answering === "last" ? ["ANSWER"] : ["ANSWER", "QUESTION", ...(closing && asked < CLOSING_QUESTIONS ? (["CLOSING"] as const) : [])],
  });
  const tokens = { tokensIn: answer.tokensIn, tokensOut: answer.tokensOut, tokensCached: answer.tokensCached, tokensStored: answer.tokensStored };
  if (answer.result === "said") return { kind: answer.kind, text: answer.text, source: "HAIKU", notCovered: !answer.covered, draw: answer.draw, diagram: answer.diagram, ...tokens };
  if (answer.result === "draw") return { kind: "ANSWER", text: WILL_DRAW, source: "WRITTEN", draw: true, diagram: answer.diagram, ...tokens };
  if (answer.result === "which-diagram") return { kind: "QUESTION", text: WHICH_DIAGRAM, source: "WRITTEN", ...tokens };
  if (answer.result === "answered") return { kind: "CLOSING", text: WRAP_UP, source: "WRITTEN", draw: answer.draw, diagram: answer.diagram, ...tokens };
  if (answer.result === "trouble") return "trouble";
  // "I'm done" always has a written question to fall back on, and so does an answer to the first one. Any other message has nothing, so they send it again.
  return answer.result === "unavailable" && now.kind === "MESSAGE" && answering !== "first" ? "unavailable" : written(tokens);
}
