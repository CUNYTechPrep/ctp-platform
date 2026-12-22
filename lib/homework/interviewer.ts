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
import { hintBlock, lockFellow } from "./hints";
import { isTheirs, MESSAGES_A_DAY, MESSAGES_A_PROBLEM, type ChatLine, type Interview, type Say } from "./interview-state";
import { soundsLikeTrouble } from "./reply-rules";
import { readStaffNotes, type StaffNotes } from "./staff-notes";
import { dueAt, startOfDayInNewYork } from "./weeks";
import { byLanguage, isUntouched, toWork, workHash, workSelect, type Work } from "./work";
import { writeHint } from "./write-hint";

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
  given: { tier: number; text: string; workHash: string }[];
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
      submissions: { where: { userId }, select: { id: true, status: true, ...workSelect, hints: { orderBy: { tier: "asc" }, select: { tier: true, text: true, workHash: true } }, version: { select: versionText } } },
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

const saysSomething = (text: string) => text.trim().split(/\s+/).length >= WORDS_THAT_SAY_SOMETHING;

function toInterview(chat: Chat, canAsk: boolean): Interview {
  const { lines, given, notes, untouched, closed } = chat;
  const messages = lines.filter(({ kind }) => isTheirs(kind)).length;
  const out = !canAsk ? "off" : messages >= MESSAGES_A_PROBLEM ? "problem-limit" : chat.today >= MESSAGES_A_DAY ? "day-limit" : null;
  const lastHint = lines.map(({ kind }) => kind).lastIndexOf("HINT");
  const toldUs = lines.slice(lastHint + 1).some(({ kind, text }) => kind === "MESSAGE" && saysSomething(text));
  return {
    lines: lines.map(({ position, kind, text, tier }) => ({ position, kind, text, tier })),
    out,
    common: out ? notes.interview!.facts : null,
    stuck: hintBlock({ given: given.length, lastHash: toldUs ? null : (given.at(-1)?.workHash ?? null), hash: chat.hash, untouched, today: 0, closed }),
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
  if (nothingNew) return { result: "ok", interview };

  const { itemId, userId, now } = who;
  const last = chat.lines.at(-1);
  if (last && isTheirs(last.kind) && now.getTime() - last.createdAt.getTime() < REPLY_WITHIN_MS) return { result: "busy" };

  // Their line goes in first. It holds the place, so a double click can't ask twice.
  const position = (last?.position ?? 0) + 1;
  const theirs = say.action === "message" ? { kind: "MESSAGE" as const, text: say.text.trim() } : say.action === "stuck" ? { kind: "STUCK" as const, text: "I'm stuck." } : { kind: "DONE" as const, text: "I'm done." };
  const placed = await db.$transaction(async (tx) => {
    // One at a time for each fellow, so two problems at once can't go over the daily limit.
    await lockFellow(tx, userId);
    if (say.action === "message" && (await messagesToday(tx, userId, now)) >= MESSAGES_A_DAY) return "too-many";
    return (await tx.chatMessage.createMany({ data: [{ itemId, userId, position, ...theirs, createdAt: now }], skipDuplicates: true })).count === 1;
  });
  if (placed === "too-many") return { result: "ok", interview: toInterview({ ...chat, today: MESSAGES_A_DAY }, router !== null) };
  if (!placed) return { result: "busy" };
  const takeBack = () => db.chatMessage.deleteMany({ where: { itemId, userId, position } });

  // Past the limits the buttons still work, with what an instructor wrote.
  const usable = interview.out === null ? router : null;
  let reply: Reply | "trouble" | "unavailable";
  try {
    reply = theirs.kind === "STUCK" ? await hintReply(db, chat, usable, now) : await chatReply(chat, usable, theirs);
  } catch (error) {
    await takeBack();
    throw error;
  }
  if (typeof reply === "string") {
    await takeBack();
    return { result: reply, interview: reply === "unavailable" ? { ...interview, common: chat.notes.interview!.facts } : interview };
  }
  await db.chatMessage.createMany({ data: [{ itemId, userId, position: position + 1, ...reply, createdAt: new Date(Math.max(Date.now(), now.getTime())) }], skipDuplicates: true });
  return { result: "ok", interview: (await loadInterview(db, who, router !== null))! };
}

async function hintReply(db: Db, chat: Chat, router: AskRouter | null, now: Date): Promise<Reply> {
  const tier = chat.given.length + 1;
  const { prompt, map, notes, work, hash } = chat;
  const hint = await writeHint(router, { tier, notes, prompt, map, work, earlier: chat.given.map(({ text }) => text) });
  // A hint button in another tab may have given the same one.
  const submissionId = chat.submissionId!;
  await db.hint.createMany({ data: [{ submissionId, tier, ...hint, workHash: hash, createdAt: now }], skipDuplicates: true });
  const { text, source } = await db.hint.findUniqueOrThrow({ where: { submissionId_tier: { submissionId, tier } }, select: { text: true, source: true } });
  return { kind: "HINT", tier, text, source, tokensIn: hint.tokensIn, tokensOut: hint.tokensOut };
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
