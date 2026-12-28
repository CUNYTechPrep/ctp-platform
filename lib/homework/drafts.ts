// Saving a fellow's work as they go.

import { z } from "zod";

import type { Db } from "../auth/store";
import type { HomeworkPlace } from "./access";
import { designAnswersSchema, usesAllowedKinds } from "./design-answers";
import { claimsSchema, safeClaims } from "./entry";
import { canStillChange, openTo } from "./fellow";
import { toDatabase } from "./languages";
import { loadOut } from "./out";
import { pullProblem } from "./pull-link";
import { isEarlierTry, SAVE_ID } from "./save-id";
import { dueAt } from "./weeks";

export const MAX_ANSWER_CHARS = 50_000;
const text = z.string().max(MAX_ANSWER_CHARS, "That's longer than the 50,000 characters that fit.");
export const saveIdSchema = z.string().regex(SAVE_ID).optional();

export const draftSchema = z
  .object({
    /** The save this one builds on. Null for the first. */
    expectedUpdatedAt: z.iso.datetime().nullable(),
    /** Who opened the page. Someone else may have signed in on this computer since. */
    openedBy: z.string().min(1).max(100),
    /** The version the page shows. A first save starts the work on that one, even if a newer one came out since. */
    versionId: z.string().min(1).max(100),
    saveId: saveIdSchema,
    language: z.enum(["typescript", "python"]).optional(),
    code: z.object({ typescript: text.optional(), python: text.optional() }).strict().optional(),
    body: text.optional(),
    /** For the weekly entry. */
    claims: claimsSchema.optional(),
    /** All of the drawings, in order. */
    answers: designAnswersSchema.optional(),
  })
  .strict();

export type DraftInput = z.infer<typeof draftSchema>;
export type SaveResult = { ok: true; updatedAt: Date } | { ok: false; reason: "not-theirs" | "missing" | "stale" | "closed" | "wrong-kind" } | { ok: false; reason: "not-a-pull"; message: string };

/** Always later than the last save, so a tab that is behind never holds the same date. */
export const nextUpdate = (last: Date | undefined, now: Date): Date => (last && now <= last ? new Date(last.getTime() + 1) : now);

export async function saveDraft(db: Db, { place, userId, itemId, input, now }: { place: HomeworkPlace; userId: string; itemId: string; input: DraftInput; now: Date }): Promise<SaveResult> {
  if (input.openedBy !== userId) return { ok: false, reason: "not-theirs" };
  const out = await loadOut(db, place, now, { id: itemId });
  const item = await db.homeworkItem.findFirst({
    where: { AND: [openTo(place, userId, out), { id: itemId }] },
    select: {
      week: true,
      kind: true,
      diagrams: true,
      submissions: { where: { userId }, select: { id: true, status: true, updatedAt: true, saveId: true } },
    },
  });
  if (!item) return { ok: false, reason: "missing" };

  const existing = item.submissions[0] ?? null;
  const version = out.get(itemId)?.versionIds.find((id) => id === input.versionId);
  if (!existing && !version) return { ok: false, reason: "missing" };
  if ((existing?.updatedAt.toISOString() ?? null) !== input.expectedUpdatedAt && !isEarlierTry(existing?.saveId, input.saveId)) return { ok: false, reason: "stale" };
  if (existing?.status === "SUBMITTED") {
    const classes = await db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } });
    if (!canStillChange(existing.status, dueAt(classes, item.week), now)) return { ok: false, reason: "closed" };
    // Their TA may be reading it already, so a link that's half typed doesn't take its place.
    const problem = item.kind === "REPO" && input.body !== undefined ? await pullProblem(db, { userId, itemId, link: input.body }) : null;
    if (problem) return { ok: false, reason: "not-a-pull", message: `${problem} Until then, the link you turned in stays.` };
  }

  const answers = item.diagrams === "NONE" ? undefined : input.answers;
  // Words for a drawn exercise or an entry come from a page that is out of date. Saying "saved" would lose them.
  if ((item.diagrams !== "NONE" || item.kind === "ENTRY") && input.body !== undefined) return { ok: false, reason: "wrong-kind" };
  if (answers && !usesAllowedKinds(answers, item.diagrams)) return { ok: false, reason: "wrong-kind" };

  const isCode = item.kind === "CODE";
  const values = { language: isCode && input.language ? toDatabase(input.language) : undefined, body: isCode ? undefined : input.body, claims: item.kind === "ENTRY" && input.claims ? safeClaims(input.claims) : undefined, saveId: input.saveId ?? null };
  const drafts = isCode ? (["typescript", "python"] as const).flatMap((language) => (input.code?.[language] === undefined ? [] : [{ language: toDatabase(language), code: input.code[language] }])) : [];

  const updated = nextUpdate(existing?.updatedAt, now);
  try {
    const updatedAt = await db.$transaction(async (tx) => {
      let submissionId = existing?.id;
      if (submissionId) {
        // The date is checked again here, so two tabs saving at the same moment can't both win.
        const { count } = await tx.submission.updateMany({ where: { id: submissionId, updatedAt: existing!.updatedAt }, data: { ...values, updatedAt: updated } });
        if (count === 0) return null;
      } else {
        submissionId = (await tx.submission.create({ data: { itemId, userId, versionId: version!, ...values, updatedAt: updated }, select: { id: true } })).id;
      }
      for (const { language, code } of drafts) {
        await tx.codeDraft.upsert({ where: { submissionId_language: { submissionId, language } }, update: { code }, create: { submissionId, language, code } });
      }
      if (answers) {
        await tx.designAnswer.deleteMany({ where: { submissionId } });
        await tx.designAnswer.createMany({ data: answers.map((answer, index) => ({ submissionId, position: index + 1, ...answer })) });
      }
      return updated;
    });
    return updatedAt ? { ok: true, updatedAt } : { ok: false, reason: "stale" };
  } catch (error) {
    // Two first saves at once: the second one finds the row already there.
    if ((error as { code?: string }).code === "P2002") return { ok: false, reason: "stale" };
    throw error;
  }
}
