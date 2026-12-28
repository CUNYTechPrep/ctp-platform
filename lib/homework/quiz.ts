// Closing a quiz in a section. It opens with publishVersion(), and only when an instructor does that: no date and no
// class opens one (planOf in out.ts). Once it's closed it stays closed, because fellows can see how they did.

import { writeAudit } from "../admin/write-audit";
import type { Db } from "../auth/store";
import { canPublish, type HomeworkViewer } from "./access";
import { lockCohort, LONG_WRITE } from "./long-write";
import { loadOutPerSection } from "./out";

/** Whether it's open now, closed, or hasn't been opened. */
export type QuizState = "waiting" | "open" | "closed";
export type QuizSection = { id: string; name: string; state: QuizState; /** How many turned it in. */ turnedIn: number; /** How many have something saved that isn't turned in. */ working: number };

/** A quiz in each section that has it, for whoever may open it. */
export async function loadQuizSections(db: Db, itemId: string, now: Date): Promise<QuizSection[]> {
  const there = await loadOutPerSection(db, itemId, now);
  const [sections, closings, work] = await Promise.all([
    db.section.findMany({ where: { id: { in: there.map(({ sectionId }) => sectionId) } }, orderBy: { slug: "asc" }, select: { id: true, name: true, members: { where: { role: "FELLOW", userId: { not: null } }, select: { userId: true } } } }),
    db.quizClosing.findMany({ where: { itemId }, select: { sectionId: true } }),
    db.submission.findMany({ where: { itemId }, select: { userId: true, status: true } }),
  ]);
  return sections.map(({ id, name, members }) => {
    const theirs = work.filter(({ userId }) => members.some((member) => member.userId === userId));
    const state = closings.some(({ sectionId }) => sectionId === id) ? "closed" : there.find(({ sectionId }) => sectionId === id)?.out ? "open" : "waiting";
    return { id, name, state, turnedIn: theirs.filter(({ status }) => status === "SUBMITTED").length, working: theirs.filter(({ status }) => status === "DRAFT").length };
  });
}

export type CloseResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

/** Ends a quiz in one section. What a fellow there had saved is turned in with it, so nobody loses their answers. */
export async function closeQuiz(db: Db, viewer: HomeworkViewer, { itemId, sectionId }: { itemId: string; sectionId: string }, now = new Date()): Promise<CloseResult> {
  const missing = { ok: false, status: 404, message: "There's no quiz here." } as const;
  const item = await db.homeworkItem.findFirst({ where: { id: itemId, quiz: true }, select: { semesterId: true, track: true, cohortId: true } });
  if (!item || !canPublish(viewer, item)) return missing;
  return db.$transaction(async (tx): Promise<CloseResult> => {
    // The same lock as opening it.
    await lockCohort(tx, item.cohortId);
    const there = (await loadOutPerSection(tx, itemId, now)).find((one) => one.sectionId === sectionId);
    if (!there) return missing;
    if (!there.out) return { ok: false, status: 409, message: "This quiz isn't open in that section." };
    const { count } = await tx.quizClosing.createMany({ data: [{ itemId, sectionId, closedAt: now }], skipDuplicates: true });
    if (count === 0) return { ok: false, status: 409, message: "This quiz is closed in that section already." };
    const drafts = await tx.submission.findMany({ where: { itemId, status: "DRAFT", user: { sectionMemberships: { some: { sectionId, role: "FELLOW" } } } }, select: { id: true } });
    // Just before it closed, so it isn't late.
    const submittedAt = new Date(now.getTime() - 1);
    const turnedIn = await tx.submission.updateMany({ where: { id: { in: drafts.map(({ id }) => id) }, status: "DRAFT" }, data: { status: "SUBMITTED", submittedAt, updatedAt: now } });
    await writeAudit(tx, { action: "homework.quiz_closed", actorId: viewer.userId, targetType: "homework_item", targetId: itemId, metadata: { sections: [sectionId], turnedInByClosing: turnedIn.count } });
    return { ok: true };
  }, LONG_WRITE);
}
