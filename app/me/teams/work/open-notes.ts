import { requireUser, withViewer } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { loadReader, type Reader } from "@/lib/team-notes/service";

/** The first step of each page about teams that has notes. `load` gives null for someone it isn't for. */
export async function openNotes<T>(path: string, load: (db: Db, reader: Reader, now: Date) => Promise<T | null>): Promise<{ data: T | null; userId: string }> {
  const { user } = await requireUser(path);
  return { data: await withViewer(async (_session, db) => load(db, await loadReader(db, await loadHomeworkViewer(db, user)), new Date())), userId: user.id };
}
