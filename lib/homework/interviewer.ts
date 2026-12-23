// The interviewer: a typed chat on one problem (docs/homework.md). The server
// decides what may come next. Haiku only writes the words, and there's something
// an instructor wrote for every time it can't.

import type { AskRouter } from "../ai/classroom-router";
import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import type { HomeworkPlace } from "./access";
import { askInterviewer } from "./ask-interviewer";
import type { Diagram } from "./diagram";
import { canStillChange, visibleTo } from "./fellow";
import { giveHint, hintBlock, lockFellow } from "./hints";
import { isTheirs, MESSAGES_A_DAY, MESSAGES_A_PROBLEM, type ChatLine, type Interview, type Say } from "./interview-state";
import { soundsLikeTrouble } from "./reply-rules";
import { readStaffNotes, type StaffNotes } from "./staff-notes";
import { dueAt, startOfDayInNewYork } from "./weeks";
import { byLanguage, isUntouched, toWork, workHash, workSelect, type Work } from "./work";

type Who = { place: HomeworkPlace; userId: string; itemId: string; now: Date };

/** A second tab waits this long for the first one's reply. After that the reply was lost, and they can go on. */
const REPLY_WITHIN_MS = 60_000;
/** Saying what they tried opens the next hint too. "ok" doesn't say it. */
const WORDS_THAT_SAY_SOMETHING = 4;
const CLOSING_QUESTIONS = 2;

const NO_GOOD_REPLY = "I can't put that one well. Pick what makes sense to you, and tell me why.";
const THATS_ALL = "Those are my questions. Turn it in when you're ready.";

type Chat = {
  versionId: string;
  prompt: string;
  map: Diagram | null;
  notes: StaffNotes;
  work: Work;
  hash: string;
  submissionId: string | null;
  given: { tier: number; text: string; source: "HAIKU" | "WRITTEN"; workHash: string }[];
  /** With the empty ones too: a message whose answer never came. */
  lines: (ChatLine & { createdAt: Date })[];
  untouched: boolean;
  closed: boolean;
  today: number;
};

const versionText = { id: true, prompt: true, appMap: true, starters: { select: { language: true, code: true } } } as const satisfies Prisma.HomeworkVersionSelect;

const messagesToday = (db: Pick<Db, "chatMessage">, userId: string, now: Date) =>
  db.chatMessage.count({ where: { userId, kind: { in: ["MESSAGE", "STUCK", "DONE"] }, createdAt: { gte: startOfDayInNewYork(now) } } });

async function readChat(db: Db, { place, userId, itemId, now }: Who): Promise<Chat | null> {
  const item = await db.homeworkItem.findFirst({
    where: { ...visibleTo(place), id: itemId, interviewerOn: true },
    select: {
      kind: true,
      diagrams: true,
      week: true,
      versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: versionText },
      submissions: { where: { userId }, select: { id: true, status: true, ...workSelect, hints: { orderBy: { tier: "asc" }, select: { tier: true, text: true, source: true, workHash: true } }, version: { select: versionText } } },
      chat: { where: { userId }, orderBy: { position: "asc" }, select: { position: true, kind: true, text: true, tier: true, createdAt: true } },
    },
  });
  if (!item) return null;
  const submission = item.submissions[0] ?? null;
  const version = submission?.version ?? item.versions[0]!;
  const [notes, classes, today] = await Promise.all([
    readStaffNotes(db, version.id),
    db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } }),
    messagesToday(db, userId, now),
  ]);
  // A version from before the interviewer was turned on has nothing for it to work from.
  if (!notes?.interview) return null;
  const work = toWork(submission);
  return {
    versionId: version.id,
    prompt: version.prompt,
    map: version.appMap as Diagram | null,
    notes,
    work,
    hash: workHash(work),
    submissionId: submission?.id ?? null,
    given: submission?.hints ?? [],
    lines: item.chat,
    untouched: submission === null || isUntouched(item, work, byLanguage(version.starters)),
    closed: !canStillChange(submission?.status ?? null, dueAt(classes, item.week), now),
    today,
  };
}

/** A hint they were given that isn't in the chat, because the reply was lost on its way. It comes before any new one. */
const lostHint = ({ given, lines }: Chat) => given.find(({ tier }) => !lines.some((line) => line.kind === "HINT" && line.tier === tier)) ?? null;

const saysSomething = (text: string) => text.trim().split(/\s+/).length >= WORDS_THAT_SAY_SOMETHING;

const shown = ({ lines }: Chat): ChatLine[] => lines.filter(({ text }) => text !== "").map(({ position, kind, text, tier }) => ({ position, kind, text, tier }));

function toInterview(chat: Chat, canAsk: boolean): Interview {
  const { lines, given, notes, untouched, closed } = chat;
  const messages = lines.filter(({ kind }) => isTheirs(kind)).length;
  const out = !canAsk ? "off" : messages >= MESSAGES_A_PROBLEM ? "problem-limit" : chat.today >= MESSAGES_A_DAY ? "day-limit" : null;
  const lastHint = lines.map(({ kind }) => kind).lastIndexOf("HINT");
  const toldUs = lines.slice(lastHint + 1).some(({ kind, text }) => kind === "MESSAGE" && saysSomething(text));
  return {
    lines: shown(chat),
    out,
    common: out ? notes.interview!.facts : null,
    stuck: !closed && lostHint(chat) ? null : hintBlock({ given: given.length, lastHash: toldUs ? null : (given.at(-1)?.workHash ?? null), hash: chat.hash, untouched, today: 0, closed }),
    done: untouched ? "empty" : lines.filter(({ kind }) => kind === "CLOSING").length >= CLOSING_QUESTIONS ? "finished" : null,
    closed,
  };
}

/** The chat so far. Null when this problem has no interviewer, or isn't theirs to see. */
export async function loadInterview(db: Db, who: Who, canAsk: boolean): Promise<Interview | null> {
  const chat = await readChat(db, who);
  return chat && toInterview(chat, canAsk);
}

export type TalkResult =
  | { result: "ok"; interview: Interview }
  /** The chat is closed or a limit is reached, maybe from another tab. Their message wasn't saved. */
  | { result: "not-taken"; interview: Interview }
  /** They may be in danger. Nothing was saved, and the page shows where to get help. */
  | { result: "trouble"; interview: Interview }
  /** Haiku couldn't answer. Their message wasn't saved, so they can send it again, and read the common questions meanwhile. */
  | { result: "unavailable"; interview: Interview }
  /** Another tab is still waiting for a reply. */
  | { result: "busy" }
  | { result: "missing" };

type Reply = { kind: "ANSWER" | "QUESTION" | "HINT" | "CLOSING"; text: string; source: "HAIKU" | "WRITTEN"; tier?: number; notCovered?: boolean; tokensIn?: number; tokensOut?: number };

export async function talk(db: Db, who: Who, say: Say, router: AskRouter | null): Promise<TalkResult> {
  const chat = await readChat(db, who);
  if (!chat) return { result: "missing" };
  const interview = toInterview(chat, router !== null);
  const nothingNew = interview.closed || (say.action === "message" ? interview.out : say.action === "stuck" ? interview.stuck : interview.done) !== null;
  if (say.action === "message" && soundsLikeTrouble(say.text)) return { result: "trouble", interview };
  if (nothingNew) return { result: say.action === "message" ? "not-taken" : "ok", interview };

  const { itemId, userId, now } = who;
  const last = chat.lines.at(-1);
  if (last && isTheirs(last.kind) && now.getTime() - last.createdAt.getTime() < REPLY_WITHIN_MS) return { result: "busy" };

  // Their line goes in first. It holds the place, so a double click can't ask twice.
  // A message goes in empty, and gets its words together with the reply. So words
  // that Haiku finds worrying are never saved, not even for a moment.
  const position = (last?.position ?? 0) + 1;
  const theirs = say.action === "message" ? { kind: "MESSAGE" as const, text: say.text.trim() } : say.action === "stuck" ? { kind: "STUCK" as const, text: "I'm stuck." } : { kind: "DONE" as const, text: "I'm done." };
  const { placed, spent } = await db.$transaction(async (tx) => {
    // One at a time for each fellow, so two problems at once can't go over the daily limit.
    await lockFellow(tx, userId);
    const spent = (await messagesToday(tx, userId, now)) >= MESSAGES_A_DAY;
    if (spent && say.action === "message") return { placed: false, spent };
    const line = { itemId, userId, position, ...theirs, text: say.action === "message" ? "" : theirs.text, createdAt: now };
    return { placed: (await tx.chatMessage.createMany({ data: [line], skipDuplicates: true })).count === 1, spent };
  });
  if (spent && say.action === "message") return { result: "not-taken", interview: toInterview({ ...chat, today: MESSAGES_A_DAY }, router !== null) };
  if (!placed) return { result: "busy" };
  const takeBack = () => db.chatMessage.deleteMany({ where: { itemId, userId, position } });

  // Past the limits the buttons still work, with what an instructor wrote.
  const usable = interview.out === null && !spent ? router : null;
  let reply: Reply | "trouble" | "unavailable";
  try {
    reply = theirs.kind === "STUCK" ? await hintReply(db, chat, usable, who) : await chatReply(chat, usable, theirs);
    // Another tab went on after waiting a minute, so there's no place left for this reply. A hint comes back the next time they ask.
    if (typeof reply !== "string" && !(await saveReply(db, { itemId, userId, position, text: theirs.text, now }, reply))) reply = "unavailable";
  } catch (error) {
    await takeBack();
    throw error;
  }
  if (typeof reply === "string") {
    await takeBack();
    return { result: reply, interview: reply === "unavailable" ? { ...interview, common: chat.notes.interview!.facts } : interview };
  }
  return { result: "ok", interview: (await loadInterview(db, who, router !== null))! };
}

/** Their words and the reply, both or neither. False when another tab has taken the reply's place. */
const saveReply = (db: Db, { itemId, userId, position, text, now }: { itemId: string; userId: string; position: number; text: string; now: Date }, reply: Reply): Promise<boolean> =>
  db.$transaction(async (tx) => {
    const line = { itemId, userId, position: position + 1, ...reply, createdAt: new Date(Math.max(Date.now(), now.getTime())) };
    if ((await tx.chatMessage.createMany({ data: [line], skipDuplicates: true })).count === 0) return false;
    await tx.chatMessage.update({ where: { itemId_userId_position: { itemId, userId, position } }, data: { text } });
    return true;
  });

async function hintReply(db: Db, chat: Chat, router: AskRouter | null, { userId, now }: Who): Promise<Reply> {
  const lost = lostHint(chat);
  if (lost) return { kind: "HINT", tier: lost.tier, text: lost.text, source: lost.source };
  const { prompt, map, notes, work, hash, given } = chat;
  const question = { tier: given.length + 1, notes, prompt, map, work, earlier: given.map(({ text }) => text) };
  // A hint button in another tab may have given the same one. No daily limit here, so it can't be null.
  const { tier, text, source, tokensIn, tokensOut } = (await giveHint(db, router, question, { userId, submissionId: chat.submissionId!, workHash: hash, now, dailyLimit: false }))!;
  return { kind: "HINT", tier, text, source, tokensIn, tokensOut };
}

async function chatReply(chat: Chat, router: AskRouter | null, now: { kind: "MESSAGE" | "DONE"; text: string }): Promise<Reply | "trouble" | "unavailable"> {
  const asked = chat.lines.filter(({ kind }) => kind === "CLOSING").length;
  const written = (tokens = {}): Reply => {
    if (now.kind === "MESSAGE") return { kind: "ANSWER", text: NO_GOOD_REPLY, source: "WRITTEN", ...tokens };
    const question = chat.notes.interview!.closingQuestions[asked];
    return question ? { kind: "CLOSING", text: question, source: "WRITTEN", ...tokens } : { kind: "ANSWER", text: THATS_ALL, source: "WRITTEN", ...tokens };
  };
  if (!router) return written();

  const closing = now.kind === "DONE" || chat.lines.some(({ kind }) => kind === "DONE");
  const answer = await askInterviewer(router, {
    ...chat,
    lines: shown(chat),
    now,
    closing,
    allowed: now.kind === "DONE" ? ["CLOSING"] : ["ANSWER", "QUESTION", ...(closing && asked < CLOSING_QUESTIONS ? (["CLOSING"] as const) : [])],
  });
  const tokens = { tokensIn: answer.tokensIn, tokensOut: answer.tokensOut };
  if (answer.result === "said") return { kind: answer.kind, text: answer.text, source: "HAIKU", notCovered: !answer.covered, ...tokens };
  if (answer.result === "trouble") return "trouble";
  // "I'm done" always has a written question to fall back on. A message has nothing, so they send it again.
  return answer.result === "unavailable" && now.kind === "MESSAGE" ? "unavailable" : written(tokens);
}
