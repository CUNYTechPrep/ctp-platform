// Who asks for the level and the entries of fellows, and as what: the staff of a track for its fellows, and an instructor for the ones they
// teach now. Someone who's both gets both. A TA, or anyone else, gets nothing of it. Server only.

import { loadManager } from "../admin/managers";
import { canAny, TRACK_FELLOWS } from "../admin/scope";
import type { Db } from "../auth/store";
import { loadHomeworkViewer } from "../homework/access";
import { asTeacher, loadReader } from "../team-notes/service";
import type { Asking } from "./service";

export type AsksForLevels = Required<Pick<Asking, "manager" | "taught" | "reader">>;

export async function asksForLevels(db: Db, user: { id: string; githubLogin: string | null }, now = new Date()): Promise<AsksForLevels | null> {
  const manager = await loadManager(db, user.id, now);
  if (!manager) return null;
  const reader = await loadReader(db, await loadHomeworkViewer(db, user, now));
  if (canAny(manager, TRACK_FELLOWS)) return { manager, taught: false, reader };
  // Without what they may do as staff: for them it's only about what they teach.
  return { manager: { ...manager, staffRoles: [], extraPermissions: [] }, taught: true, reader: asTeacher(reader) };
}
