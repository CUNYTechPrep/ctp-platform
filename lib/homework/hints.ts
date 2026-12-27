// Hints: four per problem, in order, and the next one opens after a change.

import type { AskRouter } from "../ai/classroom-router";
import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import type { HomeworkPlace } from "./access";
import type { Diagram } from "./diagram";
import { canStillChange, openTo } from "./fellow";
import { HINT_TIERS } from "./hint-rules";
import { loadOut } from "./out";
import { readStaffNotes } from "./staff-notes";
import { dueAt, startOfDayInNewYork } from "./weeks";
import { byLanguage, isUntouched, toWork, workHash, workSelect } from "./work";
import { writeHint, type HintQuestion } from "./write-hint";

export const HINTS_A_DAY = 12;

/** Why there's no next hint right now. */
export type HintBlock = "empty" | "locked" | "limit" | "done" | "closed";
export type GivenHint = { tier: number; text: string };
export type HintState = { hints: GivenHint[]; block: HintBlock | null };

export function hintBlock({ given, lastHash, hash, untouched, today, closed }: { given: number; lastHash: string | null; hash: string; untouched: boolean; today: number; closed: boolean }): HintBlock | null {
  if (given >= HINT_TIERS.length) return "done";
  if (closed) return "closed";
  if (untouched) return "empty";
  if (lastHash === hash) return "locked";
  if (today >= HINTS_A_DAY) return "limit";
  return null;
}

const submissionSelect = {
  id: true,
  versionId: true,
  status: true,
  ...workSelect,
  hints: { orderBy: { tier: "asc" }, select: { tier: true, text: true, workHash: true } },
  version: { select: { hintsOn: true, prompt: true, appMap: true, starters: { select: { language: true, code: true } } } },
} as const satisfies Prisma.SubmissionSelect;

/** The hints that count for today. The limit and the page that shows it (limits-today.ts) both use this. */
export const hintsOfToday = (userId: string, now: Date) => ({ submission: { userId }, createdAt: { gte: startOfDayInNewYork(now) } }) satisfies Prisma.HintWhereInput;
const hintsSince = (db: Pick<Db, "hint">, userId: string, now: Date) => db.hint.count({ where: hintsOfToday(userId, now) });

/** Two requests from the same fellow wait for each other until the transaction ends. */
export const lockFellow = (tx: Pick<Prisma.TransactionClient, "$executeRaw">, userId: string) => tx.$executeRaw`SELECT 1 FROM "users" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

const givenSelect = { id: true, tier: true, text: true, source: true, tokensIn: true, tokensOut: true, tokensCached: true, tokensStored: true } as const satisfies Prisma.HintSelect;
type SavedHint = Prisma.HintGetPayload<{ select: typeof givenSelect }>;

/**
 * Gives one hint. The one an instructor wrote is saved first, and that takes the
 * tier and a place in the day. Only then is Haiku asked, and its hint takes the
 * written one's place. So two quick clicks ask Haiku once, nobody goes over the
 * daily limit with two problems at once, and what Haiku cost is always saved.
 * Until Haiku answers, another tab shows the written one. Null at the daily limit.
 */
export async function giveHint(db: Db, router: AskRouter | null, question: HintQuestion, row: { userId: string; submissionId: string; workHash: string; now: Date; dailyLimit: boolean }): Promise<SavedHint | null> {
  const { userId, submissionId, workHash, now, dailyLimit } = row;
  const { tier, notes } = question;
  const { hint, ours } = await db.$transaction(async (tx) => {
    await lockFellow(tx, userId);
    const there = await tx.hint.findUnique({ where: { submissionId_tier: { submissionId, tier } }, select: givenSelect });
    if (there) return { hint: there, ours: false };
    if (dailyLimit && (await hintsSince(tx, userId, now)) >= HINTS_A_DAY) return { hint: null, ours: false };
    const text = notes.hints.find((note) => note.tier === tier)!.writtenHint;
    return { hint: await tx.hint.create({ data: { submissionId, tier, text, source: "WRITTEN", workHash, createdAt: now }, select: givenSelect }), ours: true };
  });
  if (!hint || !ours || !router) return hint;
  return db.hint.update({ where: { id: hint.id }, data: await writeHint(router, question), select: givenSelect });
}

/** Reads a fellow's hints on a problem, and gives the next one when `ask` is set and nothing blocks it. Without a router it gives the written one. */
export async function nextHint(db: Db, { place, userId, itemId, now, ask, router = null }: { place: HomeworkPlace; userId: string; itemId: string; now: Date; ask: boolean; router?: AskRouter | null }): Promise<HintState | null> {
  const out = await loadOut(db, place, now, { id: itemId });
  const item = await db.homeworkItem.findFirst({
    where: { AND: [openTo(place, userId, out), { id: itemId }] },
    select: { kind: true, diagrams: true, week: true, submissions: { where: { userId }, select: submissionSelect } },
  });
  if (!item) return null;
  const submission = item.submissions[0];
  if (!(out.get(itemId)?.newest ?? submission?.version)?.hintsOn) return null;
  if (!submission) return { hints: [], block: "empty" };

  const [today, classes] = await Promise.all([
    hintsSince(db, userId, now),
    db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } }),
  ]);
  const work = toWork(submission, item.diagrams);
  const hash = workHash(work);
  const hints = submission.hints.map(({ tier, text }) => ({ tier, text }));
  const state = {
    given: hints.length,
    lastHash: submission.hints.at(-1)?.workHash ?? null,
    hash,
    untouched: isUntouched(item, work, byLanguage(submission.version.starters)),
    today,
    closed: !canStillChange(submission.status, dueAt(classes, item.week), now),
  };
  const block = hintBlock(state);
  if (!ask || block) return { hints, block };

  const tier = hints.length + 1;
  const notes = await readStaffNotes(db, submission.versionId);
  if (!notes?.hints.some((row) => row.tier === tier)) return { hints, block: "done" };
  const { prompt, appMap } = submission.version;
  const question = { tier, notes, prompt, map: appMap as Diagram | null, work, earlier: hints.map(({ text }) => text) };
  const saved = await giveHint(db, router, question, { userId, submissionId: submission.id, workHash: hash, now, dailyLimit: true });
  if (!saved) return { hints, block: "limit" };
  return { hints: [...hints, { tier, text: saved.text }], block: hintBlock({ ...state, given: tier, lastHash: hash, today: today + 1 }) };
}
