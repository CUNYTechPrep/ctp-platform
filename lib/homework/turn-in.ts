import type { Db } from "../auth/store";
import type { HomeworkPlace } from "./access";
import { canStillChange, visibleTo } from "./fellow";
import { toRunner } from "./languages";
import { dueAt } from "./weeks";
import { isUntouched } from "./work";

export type TurnInResult = { ok: true; updatedAt: Date; late: boolean } | { ok: false; reason: "missing" | "stale" | "closed" | "empty" };

/**
 * Turns in what is saved. Before the due date the fellow can keep changing it.
 * After it, the work is marked late and can't change anymore. Turning in twice
 * keeps the first date.
 */
export async function turnIn(db: Db, { place, userId, itemId, expectedUpdatedAt, now }: { place: HomeworkPlace; userId: string; itemId: string; expectedUpdatedAt: string | null; now: Date }): Promise<TurnInResult> {
  const item = await db.homeworkItem.findFirst({
    where: { ...visibleTo(place), id: itemId },
    select: {
      kind: true,
      week: true,
      versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { id: true } },
      submissions: {
        where: { userId },
        select: { id: true, status: true, updatedAt: true, body: true, language: true, codeDrafts: { select: { language: true, code: true } }, version: { select: { starters: { select: { language: true, code: true } } } } },
      },
    },
  });
  if (!item) return { ok: false, reason: "missing" };
  const submission = item.submissions[0] ?? null;
  if ((submission?.updatedAt.toISOString() ?? null) !== expectedUpdatedAt) return { ok: false, reason: "stale" };

  const byLanguage = (rows: { language: "TYPESCRIPT" | "PYTHON"; code: string }[]) => Object.fromEntries(rows.map(({ language, code }) => [toRunner(language), code]));
  const work = { body: submission?.body ?? "", language: submission?.language ? toRunner(submission.language) : null, drafts: byLanguage(submission?.codeDrafts ?? []) };
  if (isUntouched(item.kind, work, byLanguage(submission?.version.starters ?? []))) return { ok: false, reason: "empty" };

  const classes = await db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } });
  const due = dueAt(classes, item.week);
  const late = due !== null && now >= due;
  if (submission?.status === "SUBMITTED") return canStillChange("SUBMITTED", due, now) ? { ok: true, updatedAt: submission.updatedAt, late: false } : { ok: false, reason: "closed" };

  const turnedIn = { status: "SUBMITTED", submittedAt: now, updatedAt: now } as const;
  if (!submission) {
    // Only something to tick off has nothing saved by now.
    const { count } = await db.submission.createMany({ data: [{ itemId, userId, versionId: item.versions[0]!.id, ...turnedIn }], skipDuplicates: true });
    return count === 1 ? { ok: true, updatedAt: now, late } : { ok: false, reason: "stale" };
  }
  const { count } = await db.submission.updateMany({ where: { id: submission.id, updatedAt: submission.updatedAt }, data: turnedIn });
  return count === 1 ? { ok: true, updatedAt: now, late } : { ok: false, reason: "stale" };
}
