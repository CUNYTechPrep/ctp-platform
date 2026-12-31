// The one reader of a dataset's content. Whoever sees the problem can download its data.

import type { Db } from "../auth/store";
import { canPublish, placeToTalk, type HomeworkViewer } from "./access";
import { loadProblem } from "./fellow";
import { NOTEBOOK, notebookName } from "./notebook";

export type OnPage = { itemId: string; versionId?: string | null; section?: string | null; now: Date };

/** The version on this person's page. `section` is the one that staff have open. With `versionId` it's an instructor's preview, which can be a draft. */
export async function versionOnPage(db: Db, viewer: HomeworkViewer, { itemId, versionId = null, section = null, now }: OnPage): Promise<string | null> {
  const item = await db.homeworkItem.findUnique({ where: { id: itemId }, select: { week: true, slug: true, semesterId: true, track: true } });
  if (!item) return null;
  if (versionId !== null) {
    const isIts = canPublish(viewer, item) && (await db.homeworkVersion.count({ where: { id: versionId, itemId } })) > 0;
    return isIts ? versionId : null;
  }
  const seen = await placeToTalk(db, viewer, itemId, section);
  const problem = seen && (await loadProblem(db, seen.place, viewer.userId, item.week, item.slug, seen.looking, now));
  return problem ? problem.versionId : null;
}

/** `saveAs` is the file's own name. A notebook has the problem's, because every problem's is called the same. */
export async function loadDataFile(db: Db, viewer: HomeworkViewer, { name, ...asked }: OnPage & { name: string }): Promise<{ saveAs: string; content: string } | null> {
  const versionId = await versionOnPage(db, viewer, asked);
  const found = versionId === null ? null : await db.homeworkDataFile.findUnique({ where: { versionId_name: { versionId, name } }, select: { content: true, version: { select: { item: { select: { slug: true } } } } } });
  return found && { saveAs: name === NOTEBOOK ? notebookName(found.version.item.slug) : name, content: found.content };
}
