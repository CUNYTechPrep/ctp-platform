// Saying that a part of a weekly entry counts as evidence, and what to do better. Only whoever decides about the
// fellow's level does that, and the fellow reads it on their advancement page.

import { createHash } from "node:crypto";

import { writeAudit } from "../admin/write-audit";
import { lockManager, managesFellow, managesTeams } from "../admin/managers";
import { fellowPlaces } from "../admin/scope";
import type { Db } from "../auth/store";
import { toClaims, DIMENSIONS, type Claims, type Dimension } from "../homework/entry";
import type { EntryFeedback, FeedbackChange } from "./evidence";

/** Stands for the words, the link and the turns of one part. */
export const wordsOf = (claims: Claims, part: Dimension) => createHash("sha256").update(JSON.stringify(claims[part], ["text", "link", "turns", "picked", "from", "who", "gap"])).digest("hex");

type Row = { part: string; accepted: boolean; note: string; words: string; at: Date };

export function feedbackOn(claims: Claims, rows: readonly Row[]): EntryFeedback {
  const on = (part: Dimension) => {
    const words = wordsOf(claims, part);
    const row = rows.find((one) => one.part === part);
    const changed = row !== undefined && row.words !== words;
    return { words, feedback: row ? { accepted: row.accepted && !changed, note: row.note, at: row.at.toISOString(), changed } : null };
  };
  return Object.fromEntries(DIMENSIONS.map(({ id }) => [id, on(id)])) as EntryFeedback;
}

export type FeedbackResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

const NOT_THERE = { ok: false, status: 404, message: "That entry isn't there, or it isn't yours to answer." } as const;
const CHANGED = { ok: false, status: 409, message: "This part changed since you opened the page. It shows the latest now, so look again." } as const;

/** Saves it and writes it to the audit log, or does neither. */
export async function giveFeedback(db: Db, { actorId, submissionId, part, accepted, note = "", seen }: FeedbackChange & { actorId: string }, now = new Date()): Promise<FeedbackResult> {
  return db.$transaction(async (tx): Promise<FeedbackResult> => {
    const whose = await tx.submission.findUnique({ where: { id: submissionId }, select: { userId: true } });
    if (!whose || whose.userId === actorId) return NOT_THERE;
    const { userId } = whose;
    const manager = await lockManager(tx, actorId, [userId], now);
    if (!manager) return NOT_THERE;
    // The fellow can save at the same moment, and two people can answer. The second one waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT "id" FROM "submissions" WHERE "id" = ${submissionId} FOR UPDATE`;
    const places = fellowPlaces(now);
    const [entry, person] = [
      await tx.submission.findUnique({ where: { id: submissionId }, select: { status: true, claims: true, item: { select: { kind: true, week: true, semesterId: true, track: true } }, feedback: { where: { part } } } }),
      await tx.user.findUnique({ where: { id: userId }, select: { status: true, cohortMemberships: { ...places, select: { ...places.select, cohortId: true } } } }),
    ];
    if (entry?.status !== "SUBMITTED" || entry.item.kind !== "ENTRY" || !person || person.status === "CLOSED") return NOT_THERE;
    if (!managesFellow(manager, person.cohortMemberships, now) || !managesTeams(manager, entry.item)) return NOT_THERE;

    const claims = toClaims(entry.claims);
    const words = wordsOf(claims, part);
    const before = entry.feedback[0];
    if (words !== seen.words || (before?.at.toISOString() ?? null) !== seen.at) return CHANGED;
    if (accepted && claims[part].text.trim() === "") return { ok: false, status: 409, message: "There's nothing written in this part." };

    const where = { submissionId_part: { submissionId, part } };
    if (accepted || note) await tx.evidenceFeedback.upsert({ where, update: { accepted, note, words, at: now }, create: { submissionId, part, accepted, note, words, at: now } });
    else if (before) await tx.evidenceFeedback.delete({ where });
    else return { ok: true };

    const was = before?.accepted === true && before.words === words;
    await writeAudit(tx, { actorId, action: accepted === was ? "evidence.note_changed" : accepted ? "evidence.accepted" : "evidence.taken_back", targetType: "user", targetId: userId, metadata: { part, week: entry.item.week } });
    return { ok: true };
  });
}
