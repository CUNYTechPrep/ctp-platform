// The first step of every homework page: who is asking, and the section they see it as.

import { notFound } from "next/navigation";

import type { Db } from "../auth/store";
import { requireUser, withViewer, type CurrentSession } from "../auth/session";
import { fellowPlace, loadHomeworkViewer, type HomeworkPlace, type HomeworkViewer } from "./access";

export type HomeworkReader = {
  session: CurrentSession;
  viewer: HomeworkViewer;
  /** Their own section, or for a TA or instructor the first one they look after. */
  place: HomeworkPlace | null;
  /** Fellows work here. A TA or an instructor only looks, and nothing they type is saved. */
  canWork: boolean;
};

export async function withHomeworkReader<T>(next: string, fn: (reader: HomeworkReader, db: Db) => Promise<T>): Promise<T> {
  await requireUser(next);
  return withViewer(async (session, db) => {
    if (!session) notFound();
    const viewer = await loadHomeworkViewer(db, session.user);
    const own = fellowPlace(viewer);
    return fn({ session, viewer, place: own ?? viewer.places[0] ?? null, canWork: own !== null }, db);
  });
}
