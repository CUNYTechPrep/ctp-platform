// Sending one part of a weekly entry again. A part that got "not yet" stays open until someone accepts it, also
// after its week is due, or they move up. Only that part, and only with something new in it.

import { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { closedByMoving } from "../badges/evidence";
import { FEEDBACK, levelAtOf, lockEntry, wordsOf } from "../badges/feedback";
import { isRunning } from "../semesters";
import type { HomeworkPlace } from "./access";
import { nextUpdate } from "./drafts";
import { claimsSchema, safeClaims, toClaims, unfinishedClaim, type Claims } from "./entry";
import { openTo } from "./fellow";
import { loadOut } from "./out";

const page = {
  /** Who opened the page. Someone else may have signed in on this computer since. */
  openedBy: z.string().min(1).max(100),
  /** What the page showed: what the part said, and the answer they read. */
  seen: z.object({ words: z.string().max(100), at: z.iso.datetime() }).strict(),
};
const { agents, execution } = claimsSchema.shape;
/** One part, whole. Only Agents has turns. */
export const sendClaimSchema = z.discriminatedUnion("part", [
  z.object({ ...page, part: z.literal("agents"), claim: agents }).strict(),
  z.object({ ...page, part: z.enum(["execution", "ownership", "collaboration"]), claim: execution }).strict(),
]);
export type SendClaimInput = z.infer<typeof sendClaimSchema>;
export type SendClaimResult = { ok: true; updatedAt: Date } | { ok: false; reason: "not-theirs" | "missing" | "closed" | "over" | "moved-up" | "stale" | "unchanged" } | { ok: false; reason: "unfinished"; message: string };

/**
 * Puts what they sent in place of that part. When they turned the entry in, whether that was on time and the rest of the entry stay as
 * they are. The words that got the last answer are kept with it, and words nobody answered aren't (lib/badges/feedback.ts).
 */
export async function sendClaim(db: Db, { place, userId, itemId, input, now }: { place: HomeworkPlace; userId: string; itemId: string; input: SendClaimInput; now: Date }): Promise<SendClaimResult> {
  const { openedBy, part, claim, seen } = input;
  if (openedBy !== userId) return { ok: false, reason: "not-theirs" };
  // The same homework as on their pages, so it ends with their semester, and when they're dropped.
  const theirs = { userId, status: "SUBMITTED" as const, item: { AND: [openTo(place, userId, await loadOut(db, place, now, { id: itemId })), { id: itemId, kind: "ENTRY" as const }] } } satisfies Prisma.SubmissionWhereInput;
  return db.$transaction(async (tx): Promise<SendClaimResult> => {
    const found = await tx.submission.findFirst({ where: theirs, select: { id: true } });
    if (!found) return { ok: false, reason: "missing" };
    // An answer can arrive at this very moment. Whoever is second sees what the first did.
    await lockEntry(tx, found.id);
    const entry = await tx.submission.findUniqueOrThrow({ where: { id: found.id }, select: { claims: true, updatedAt: true } });
    const last = await tx.evidenceFeedback.findFirst({ where: { submissionId: found.id, part }, orderBy: { at: "desc" }, select: FEEDBACK });

    const before = toClaims(entry.claims);
    const sent: Claims = safeClaims({ ...before, [part]: claim });
    const [words, newWords] = [wordsOf(before, part), wordsOf(sent, part)];
    // It arrived before, and only the answer got lost.
    if (words === newWords && seen.words !== words) return { ok: true, updatedAt: entry.updatedAt };
    // Someone without a place in the next semester still opens their old homework. Nobody would answer this.
    if (!(await isRunning(tx, place.semesterId, now))) return { ok: false, reason: "over" };
    if (!last?.notYet) return { ok: false, reason: "closed" };
    if (closedByMoving({ notYet: true, at: last.at.toISOString() }, await levelAtOf(tx, userId))) return { ok: false, reason: "moved-up" };
    if (seen.words !== words || seen.at !== last.at.toISOString()) return { ok: false, reason: "stale" };
    if (words === newWords) return { ok: false, reason: "unchanged" };
    const unfinished = unfinishedClaim(sent, part);
    if (unfinished) return { ok: false, reason: "unfinished", message: unfinished };

    const updatedAt = nextUpdate(entry.updatedAt, now);
    // Only this part, so another one that we can't read stays the way it was saved.
    await tx.submission.update({ where: { id: found.id }, data: { claims: { ...(entry.claims as Prisma.InputJsonObject), [part]: sent[part] }, updatedAt, saveId: null } });
    // Back to what got the answer means that nothing waits for another look.
    await tx.evidenceFeedback.update({ where: { submissionId_part_at: { submissionId: found.id, part, at: last.at } }, data: { resentAt: newWords === last.words ? null : nextUpdate(last.at, now) } });
    return { ok: true, updatedAt };
  });
}
