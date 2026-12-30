import type { Db } from "../auth/store";
import type { HomeworkPlace } from "./access";
import { unfinishedDiagram } from "./design-answers";
import { nextUpdate } from "./drafts";
import { loadOut } from "./out";
import { isEarlierTry } from "./save-id";
import { unfinishedEntry } from "./entry";
import { settleExcuse } from "./excuses";
import { canStillChange, isQuizOver, openTo } from "./fellow";
import { lockFellow } from "./hints";
import { pullProblem } from "./pull-link";
import { toQuestions } from "./questions";
import { datesIn, dueOf } from "./weeks";
import { whatCountsFor } from "./on-teams";
import { byLanguage, isUntouched, toWork, workSelect } from "./work";

export type TurnInResult = { ok: true; updatedAt: Date; late: boolean } | { ok: false; reason: "not-theirs" | "missing" | "stale" | "closed" | "empty" | "past-due" } | { ok: false; reason: "unfinished"; message: string };

/**
 * Turns in what is saved. Before the due date the fellow can keep changing it.
 * After it, the work is marked late and can't change anymore. Turning in twice
 * keeps the first date. A request to be excused goes away with its reason, and
 * with an approved one the work isn't late.
 */
export async function turnIn(db: Db, { place, userId, itemId, expectedUpdatedAt, saveId, versionId, openedBy, lateIsFine, now }: { place: HomeworkPlace; userId: string; itemId: string; expectedUpdatedAt: string | null; saveId?: string; versionId: string; openedBy: string; lateIsFine: boolean; now: Date }): Promise<TurnInResult> {
  if (openedBy !== userId) return { ok: false, reason: "not-theirs" };
  const out = await loadOut(db, place, now, { id: itemId });
  const item = await db.homeworkItem.findFirst({
    where: { AND: [openTo(place, userId, out), { id: itemId }] },
    select: {
      kind: true,
      diagrams: true,
      week: true,
      quiz: true,
      interviewPrep: true,
      tour: true,
      ...datesIn(place.sectionId),
      submissions: {
        where: { userId },
        select: { id: true, status: true, updatedAt: true, saveId: true, ...workSelect, version: { select: { questions: true, starters: { select: { language: true, code: true } } } } },
      },
    },
  });
  if (!item) return { ok: false, reason: "missing" };
  const submission = item.submissions[0] ?? null;
  if ((submission?.updatedAt.toISOString() ?? null) !== expectedUpdatedAt && !isEarlierTry(submission?.saveId, saveId)) return { ok: false, reason: "stale" };

  // What was saved is turned in by closing it, so there's nothing left to do here.
  if (isQuizOver(item, out.has(itemId))) return { ok: false, reason: "closed" };

  const work = toWork(submission, item.diagrams);
  if (isUntouched({ ...item, questions: toQuestions(submission?.version.questions) }, work, byLanguage(submission?.version.starters ?? []))) return { ok: false, reason: "empty" };
  const unfinished = item.kind === "ENTRY" ? unfinishedEntry(work.claims) : item.kind === "REPO" ? // What they turned in before stays the way it is, also a link to a repo.
      submission?.status === "SUBMITTED" ? null : await pullProblem(db, { userId, itemId, link: work.body }) : item.diagrams === "NONE" ? null : unfinishedDiagram(work.answers);
  if (unfinished) return { ok: false, reason: "unfinished", message: unfinished };

  const classes = await db.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } });
  const { due } = await whatCountsFor(db, place, userId, { ...item, due: dueOf(item, classes), classes });
  const late = due !== null && now >= due;
  if (submission?.status === "SUBMITTED") return canStillChange("SUBMITTED", due, now) ? { ok: true, updatedAt: submission.updatedAt, late: false } : { ok: false, reason: "closed" };

  // The due date passed while the page was open. Late work is final, so they hear that first.
  if (late && !lateIsFine) return { ok: false, reason: "past-due" };

  const updatedAt = nextUpdate(submission?.updatedAt, now);
  const turnedIn = { status: "SUBMITTED", submittedAt: now, updatedAt, saveId: saveId ?? null } as const;
  // The work goes in and the reason goes away together, or neither does.
  const save = (write: (tx: Pick<Db, "submission">) => Promise<{ count: number }>) =>
    db.$transaction(async (tx): Promise<TurnInResult> => {
      await lockFellow(tx, userId);
      if ((await write(tx)).count === 0) return { ok: false, reason: "stale" };
      const excused = await settleExcuse(tx, { userId, itemId });
      return { ok: true, updatedAt, late: late && !excused };
    });
  if (!submission) {
    const version = out.get(itemId)?.versionIds.find((id) => id === versionId);
    if (!version) return { ok: false, reason: "missing" };
    // Only something to tick off has nothing saved by now.
    return save((tx) => tx.submission.createMany({ data: [{ itemId, userId, versionId: version, ...turnedIn }], skipDuplicates: true }));
  }
  return save((tx) => tx.submission.updateMany({ where: { id: submission.id, updatedAt: submission.updatedAt }, data: turnedIn }));
}
