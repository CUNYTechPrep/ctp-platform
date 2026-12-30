// The one reader of a task's starter code. Whoever sees the problem can download it, by the same rule as its data.

import type { Db } from "../auth/store";
import type { HomeworkViewer } from "./access";
import { versionOnPage, type OnPage } from "./data-files";

export async function loadStarterRepo(db: Db, viewer: HomeworkViewer, asked: OnPage): Promise<{ slug: string; content: Uint8Array<ArrayBuffer> } | null> {
  const versionId = await versionOnPage(db, viewer, asked);
  const found = versionId === null ? null : await db.homeworkStarterRepo.findUnique({ where: { versionId }, select: { content: true, version: { select: { item: { select: { slug: true } } } } } });
  return found && { slug: found.version.item.slug, content: new Uint8Array(found.content) };
}
