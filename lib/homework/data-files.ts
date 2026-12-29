// The one reader of a dataset's content. Whoever sees the problem can download its data.

import type { Db } from "../auth/store";
import { canPublish, placeToTalk, type HomeworkViewer } from "./access";
import { loadProblem } from "./fellow";

const contentOf = async (db: Db, versionId: string, name: string) => (await db.homeworkDataFile.findUnique({ where: { versionId_name: { versionId, name } }, select: { content: true } }))?.content ?? null;

/** From the version on this person's page. `section` is the one that staff have open. With `versionId` it's an instructor's preview, which can be a draft. */
export async function loadDataFile(db: Db, viewer: HomeworkViewer, { itemId, name, versionId = null, section = null, now }: { itemId: string; name: string; versionId?: string | null; section?: string | null; now: Date }): Promise<string | null> {
  const item = await db.homeworkItem.findUnique({ where: { id: itemId }, select: { week: true, slug: true, semesterId: true, track: true } });
  if (!item) return null;
  if (versionId !== null) {
    const isIts = canPublish(viewer, item) && (await db.homeworkVersion.count({ where: { id: versionId, itemId } })) > 0;
    return isIts ? contentOf(db, versionId, name) : null;
  }
  const seen = await placeToTalk(db, viewer, itemId, section);
  const problem = seen && (await loadProblem(db, seen.place, viewer.userId, item.week, item.slug, seen.looking, now));
  return problem ? contentOf(db, problem.versionId, name) : null;
}
