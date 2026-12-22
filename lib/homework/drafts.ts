// Saving a fellow's work as they go.

import { z } from "zod";

import type { Db } from "../auth/store";
import type { HomeworkPlace } from "./access";
import { MAX_LOST } from "./draft-saver";
import { canStillChange } from "./fellow";
import { toDatabase } from "./languages";
import { dueAt } from "./weeks";

export const MAX_ANSWER_CHARS = 50_000;
const text = z.string().max(MAX_ANSWER_CHARS, "That's longer than the 50,000 characters that fit.");
const saveId = z.string().min(1).max(40);

export const draftSchema = z
  .object({
    /** The save this one builds on. Null for the first. */
    expectedUpdatedAt: z.iso.datetime().nullable(),
    saveId: saveId.optional(),
    /** Earlier saves from this page that never got an answer. One of them may have been saved. */
    lost: z.array(saveId).max(MAX_LOST).optional(),
    language: z.enum(["typescript", "python"]).optional(),
    code: z.object({ typescript: text.optional(), python: text.optional() }).strict().optional(),
    body: text.optional(),
  })
  .strict();

export type DraftInput = z.infer<typeof draftSchema>;
export type SaveResult = { ok: true; updatedAt: Date } | { ok: false; reason: "missing" | "stale" | "closed" };

export async function saveDraft(db: Db, { place, userId, itemId, input, now }: { place: HomeworkPlace; userId: string; itemId: string; input: DraftInput; now: Date }): Promise<SaveResult> {
  const item = await db.homeworkItem.findFirst({
    where: { id: itemId, cohortId: place.cohortId, OR: [{ sectionId: null }, { sectionId: place.sectionId }], versions: { some: { publishedAt: { not: null } } } },
    select: {
      week: true,
      kind: true,
      versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { id: true } },
      submissions: { where: { userId }, select: { id: true, status: true, updatedAt: true, saveId: true } },
    },
  });
  if (!item) return { ok: false, reason: "missing" };

  const existing = item.submissions[0] ?? null;
  const theirOwn = Boolean(existing?.saveId && input.lost?.includes(existing.saveId));
  if ((existing?.updatedAt.toISOString() ?? null) !== input.expectedUpdatedAt && !theirOwn) return { ok: false, reason: "stale" };
  if (existing?.status === "SUBMITTED") {
    const classes = await db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } });
    if (!canStillChange(existing.status, dueAt(classes, item.week), now)) return { ok: false, reason: "closed" };
  }

  const isCode = item.kind === "CODE";
  const values = { language: isCode && input.language ? toDatabase(input.language) : undefined, body: isCode ? undefined : input.body, saveId: input.saveId ?? null };
  const drafts = isCode ? (["typescript", "python"] as const).flatMap((language) => (input.code?.[language] === undefined ? [] : [{ language: toDatabase(language), code: input.code[language] }])) : [];

  try {
    const updatedAt = await db.$transaction(async (tx) => {
      let submissionId = existing?.id;
      if (submissionId) {
        // The date is checked again here, so two tabs saving at the same moment can't both win.
        const { count } = await tx.submission.updateMany({ where: { id: submissionId, updatedAt: existing!.updatedAt }, data: { ...values, updatedAt: now } });
        if (count === 0) return null;
      } else {
        submissionId = (await tx.submission.create({ data: { itemId, userId, versionId: item.versions[0]!.id, ...values, updatedAt: now }, select: { id: true } })).id;
      }
      for (const { language, code } of drafts) {
        await tx.codeDraft.upsert({ where: { submissionId_language: { submissionId, language } }, update: { code }, create: { submissionId, language, code } });
      }
      return now;
    });
    return updatedAt ? { ok: true, updatedAt } : { ok: false, reason: "stale" };
  } catch (error) {
    // Two first saves at once: the second one finds the row already there.
    if ((error as { code?: string }).code === "P2002") return { ok: false, reason: "stale" };
    throw error;
  }
}
