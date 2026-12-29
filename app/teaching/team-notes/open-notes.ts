import { notFound } from "next/navigation";

import { requireUser, withViewer } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { loadReader, type Reader } from "@/lib/team-notes/service";

/** The first step of each page with notes about teams. What `load` doesn't find is a page that isn't there. */
export async function openNotes<T>(path: string, load: (db: Db, reader: Reader, now: Date) => Promise<T | null>): Promise<{ data: T; userId: string }> {
  const { user } = await requireUser(path);
  const data = await withViewer(async (_session, db) => load(db, await loadReader(db, await loadHomeworkViewer(db, user)), new Date()));
  return data === null ? notFound() : { data, userId: user.id };
}
