// Hints: four per problem, in order, and the next one opens after a change.

import type { AskRouter } from "../ai/classroom-router";
import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import type { HomeworkPlace } from "./access";
import type { Diagram } from "./diagram";
import { canStillChange, visibleTo } from "./fellow";
import { HINT_TIERS } from "./hint-rules";
import { readStaffNotes } from "./staff-notes";
import { dueAt, startOfDayInNewYork } from "./weeks";
import { byLanguage, isUntouched, toWork, workHash, workSelect } from "./work";
import { writeHint } from "./write-hint";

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
  version: { select: { prompt: true, appMap: true, starters: { select: { language: true, code: true } } } },
} as const satisfies Prisma.SubmissionSelect;

const hintsSince = (db: Pick<Db, "hint">, userId: string, now: Date) => db.hint.count({ where: { submission: { userId }, createdAt: { gte: startOfDayInNewYork(now) } } });

/**
 * One hint at a time for each fellow. Two quick clicks both get here, and the
 * second finds the first one's hint. Two problems at once can't go over the
 * daily limit, and then this gives null.
 */
async function giveHint(db: Db, userId: string, hint: Prisma.HintUncheckedCreateInput & { createdAt: Date }): Promise<GivenHint | null> {
  const { submissionId, tier } = hint;
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "users" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
    const select = { tier: true, text: true } as const;
    const there = await tx.hint.findUnique({ where: { submissionId_tier: { submissionId, tier } }, select });
    if (there) return there;
    return (await hintsSince(tx, userId, hint.createdAt)) >= HINTS_A_DAY ? null : tx.hint.create({ data: hint, select });
  });
}

/** Reads a fellow's hints on a problem, and gives the next one when `ask` is set and nothing blocks it. Without a router it gives the written one. */
export async function nextHint(db: Db, { place, userId, itemId, now, ask, router = null }: { place: HomeworkPlace; userId: string; itemId: string; now: Date; ask: boolean; router?: AskRouter | null }): Promise<HintState | null> {
  const item = await db.homeworkItem.findFirst({
    where: { ...visibleTo(place), id: itemId, hintsOn: true },
    select: { kind: true, diagrams: true, week: true, submissions: { where: { userId }, select: submissionSelect } },
  });
  if (!item) return null;
  const submission = item.submissions[0];
  if (!submission) return { hints: [], block: "empty" };

  const [today, classes] = await Promise.all([
    hintsSince(db, userId, now),
    db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } }),
  ]);
  const work = toWork(submission);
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
  const hint = await writeHint(router, { tier, notes, prompt, map: appMap as Diagram | null, work, earlier: hints.map(({ text }) => text) });
  const saved = await giveHint(db, userId, { submissionId: submission.id, tier, ...hint, workHash: hash, createdAt: now });
  if (!saved) return { hints, block: "limit" };
  return { hints: [...hints, saved], block: hintBlock({ ...state, given: tier, lastHash: hash, today: today + 1 }) };
}
