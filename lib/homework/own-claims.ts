// What a fellow reads about their own weekly entries: the feedback on each part, and what waits for them. Server only, and only ever for themselves.

import type { Db } from "../auth/store";
import { asksForMore } from "../badges/claim-history";
import type { EntryFeedback, Rounds } from "../badges/evidence";
import { FEEDBACK, FEEDBACK_AND_ROUNDS, feedbackOn, roundsOn } from "../badges/feedback";
import type { HomeworkPlace } from "./access";
import { DIMENSIONS, toClaims, type Claims, type Dimension } from "./entry";
import { openTo } from "./fellow";
import { loadOut } from "./out";

export type OwnEntry = { submissionId: string; itemId: string; week: number; slug: string; claims: Claims; submittedAt: Date | null; feedback: EntryFeedback; rounds: Rounds };

/** One entry they turned in, by its homework or by its own id. Null when it isn't there, isn't in yet or isn't theirs. */
export async function loadOwnEntry(db: Db, userId: string, which: { itemId: string } | { submissionId: string }): Promise<OwnEntry | null> {
  const found = await db.submission.findFirst({
    where: { userId, status: "SUBMITTED", item: { kind: "ENTRY" }, ...("itemId" in which ? { itemId: which.itemId } : { id: which.submissionId }) },
    select: { id: true, itemId: true, claims: true, submittedAt: true, item: { select: { week: true, slug: true } }, feedback: { select: FEEDBACK_AND_ROUNDS } },
  });
  if (!found) return null;
  const claims = toClaims(found.claims);
  return { submissionId: found.id, itemId: found.itemId, ...found.item, claims, submittedAt: found.submittedAt, feedback: feedbackOn(claims, found.feedback), rounds: roundsOn(claims, found.feedback) };
}

export type OpenClaim = { part: Dimension; name: string; week: number; slug: string };

/** The parts that got "not yet" and wait for something new from them, by week. One they sent again waits for someone else. */
export async function loadOpenClaims(db: Db, place: HomeworkPlace, userId: string, now: Date): Promise<OpenClaim[]> {
  const out = await loadOut(db, place, now, { kind: "ENTRY" });
  const entries = await db.submission.findMany({
    where: { userId, status: "SUBMITTED", item: { AND: [openTo(place, userId, out), { kind: "ENTRY" }] }, feedback: { some: { notYet: true } } },
    orderBy: { item: { week: "asc" } },
    select: { claims: true, item: { select: { week: true, slug: true } }, feedback: { select: FEEDBACK } },
  });
  return entries.flatMap(({ claims, item, feedback }) => {
    const on = feedbackOn(toClaims(claims), feedback);
    return DIMENSIONS.filter(({ id }) => asksForMore(on[id])).map(({ id, name }) => ({ part: id, name, ...item }));
  });
}
