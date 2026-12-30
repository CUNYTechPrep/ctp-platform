// The only code that reads and writes the right answers to a set of questions, and decides who sees what of them.
//
// - A TA or an instructor of the homework's track sees all of it (maySeeSolutions).
// - A fellow sees how many they got right, which ones, the right answers and why once it's closed in every section that has it.
//   Until then they see nothing, so nobody can pass anything on to a section that still has to do it.
// - A finished version of code is never for a fellow.
//
// Nothing here goes to the router.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import type { HomeworkViewer } from "./access";
import { sectionsOf } from "./out";
import { scoreOf, toQuestions, toReplies, type KeyPart, type Score } from "./questions";
import { maySeeSolutions } from "./solutions";
import { dueOf } from "./weeks";

/** "waiting" until every section is done with it. The key has no solutions of code in it. */
export type Results = { score: Score; key: KeyPart[] } | "waiting";

const toKey = (parts: Prisma.JsonValue | undefined): KeyPart[] => (Array.isArray(parts) ? (parts as unknown as KeyPart[]) : []);

/** Whether anything changed. The newest version always gets the key as it is now, so a mistake in it can be corrected. */
export async function saveKey(tx: Pick<Db, "homeworkAnswerKey">, versionId: string, key: KeyPart[] | null): Promise<boolean> {
  if (key === null) return false;
  const before = await tx.homeworkAnswerKey.findUnique({ where: { versionId }, select: { parts: true } });
  // Compared part by part, because Postgres gives the names in a JSON column back in an order of its own.
  const plain = (parts: KeyPart[]) => JSON.stringify(parts.map(({ right, solution, why }) => [right, solution?.typescript, solution?.python, why]));
  if (before && plain(toKey(before.parts)) === plain(key)) return false;
  await tx.homeworkAnswerKey.upsert({ where: { versionId }, update: { parts: key }, create: { versionId, parts: key } });
  return true;
}

/** All of it, for whoever may see solutions. Null for anyone else. */
export async function loadKey(db: Db, viewer: HomeworkViewer, versionId: string): Promise<KeyPart[] | null> {
  if (!(await maySeeSolutions(db, viewer, versionId))) return null;
  return toKey((await db.homeworkAnswerKey.findUnique({ where: { versionId }, select: { parts: true } }))?.parts);
}

/** Whether every section that has it is done with it: the quiz is closed there, or the homework is past due. */
async function isOverEverywhere(db: Db, itemId: string, now: Date): Promise<boolean> {
  const item = await db.homeworkItem.findUnique({ where: { id: itemId }, select: { semesterId: true, track: true, sectionId: true, week: true, quiz: true, closings: { select: { sectionId: true, closedAt: true } } } });
  if (!item) return false;
  const ids = (await sectionsOf(db, item)).map(({ id }) => id);
  const classes = item.quiz ? [] : await db.classSession.findMany({ where: { sectionId: { in: ids } }, select: { sectionId: true, week: true, startsAt: true } });
  return ids.every((id) => {
    const due = dueOf({ ...item, projectDates: [], closings: item.closings.filter(({ sectionId }) => sectionId === id) }, classes.filter(({ sectionId }) => sectionId === id));
    return due !== null && due <= now;
  });
}

/** For the fellow who answered. Only call it for work that's turned in and can't change anymore. */
export async function loadResults(db: Db, { itemId, versionId, questions, replies, now }: { itemId: string; versionId: string; questions: Parameters<typeof scoreOf>[0]; replies: Parameters<typeof scoreOf>[1]; now: Date }): Promise<Results | null> {
  if (!(await isOverEverywhere(db, itemId, now))) return "waiting";
  const row = await db.homeworkAnswerKey.findUnique({ where: { versionId }, select: { parts: true } });
  if (!row) return null;
  const key = toKey(row.parts);
  return { score: scoreOf(questions, replies, key), key: key.map(({ right, why }) => ({ right, solution: null, why: right === null ? null : why })) };
}

/** The scores of turned-in work, for a section's grid. Whoever calls it has checked that this reader may read that work. */
export async function loadScores(db: Db, submissionIds: string[]): Promise<Map<string, Score>> {
  if (submissionIds.length === 0) return new Map();
  const rows = await db.submission.findMany({ where: { id: { in: submissionIds }, status: "SUBMITTED", item: { kind: "QUESTIONS" } }, select: { id: true, versionId: true, replies: true } });
  const versions = await db.homeworkVersion.findMany({ where: { id: { in: [...new Set(rows.map(({ versionId }) => versionId))] } }, select: { id: true, questions: true, answerKey: { select: { parts: true } } } });
  const byId = new Map(versions.map(({ id, questions, answerKey }) => [id, { questions: toQuestions(questions), key: toKey(answerKey?.parts) }]));
  return new Map(rows.map(({ id, versionId, replies }) => [id, scoreOf(byId.get(versionId)!.questions, toReplies(replies), byId.get(versionId)!.key)]));
}
