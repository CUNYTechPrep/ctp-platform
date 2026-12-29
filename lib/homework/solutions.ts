// The only code that reads and writes solutions. A TA or an instructor of the homework's own track and
// semester can read one, and nobody who's a fellow in that semester can, whatever else they are. Call it
// from the pages for them, and never from anything that writes to the router.

import type { Db } from "../auth/store";
import { canReadSection, type HomeworkViewer } from "./access";
import type { Solution } from "./problem-files";

/** Whether someone may see how a version is solved: its solution here, and the right answers in question-keys.ts. */
export async function maySeeSolutions(db: Db, viewer: HomeworkViewer, versionId: string): Promise<boolean> {
  const version = await db.homeworkVersion.findUnique({ where: { id: versionId }, select: { item: { select: { semesterId: true, cohortId: true, track: true } } } });
  if (!version || !canReadSection(viewer, version.item)) return false;
  const { semesterId, cohortId } = version.item;
  // Asked here and not taken from the viewer, who has only the places that count for the pages.
  const [place, membership] = await Promise.all([
    db.sectionMember.findFirst({ where: { userId: viewer.userId, role: "FELLOW", section: { semesterId } }, select: { id: true } }),
    db.cohortMembership.findFirst({ where: { userId: viewer.userId, role: "FELLOW", cohortId, droppedAt: null }, select: { id: true } }),
  ]);
  return !place && !membership;
}

/** Null when it isn't theirs to see. Then the page says nothing about one, also not that it's there. */
export async function loadSolution(db: Db, viewer: HomeworkViewer, versionId: string): Promise<{ solution: Solution | null } | null> {
  if (!(await maySeeSolutions(db, viewer, versionId))) return null;
  return { solution: await db.homeworkSolution.findUnique({ where: { versionId }, select: { typescript: true, python: true, notes: true } }) };
}

/** Whether anything changed. No solution in the files means that there's none anymore. */
export async function saveSolution(tx: Pick<Db, "homeworkSolution">, versionId: string, solution: Solution | null): Promise<boolean> {
  const before = await tx.homeworkSolution.findUnique({ where: { versionId }, select: { typescript: true, python: true, notes: true } });
  if (before === null && solution === null) return false;
  if (solution === null) {
    await tx.homeworkSolution.delete({ where: { versionId } });
    return true;
  }
  const { typescript, python, notes } = solution;
  if (before && before.typescript === typescript && before.python === python && before.notes === notes) return false;
  await tx.homeworkSolution.upsert({ where: { versionId }, update: { typescript, python, notes }, create: { versionId, typescript, python, notes } });
  return true;
}
