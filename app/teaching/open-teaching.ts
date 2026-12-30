import { forbidden } from "next/navigation";

import { loadManager, type Manager } from "@/lib/admin/managers";
import type { Db } from "@/lib/auth/store";
import { requireUser, withViewer, type CurrentSession } from "@/lib/auth/session";

/** Opens a page about the fellows someone teaches now. Only an instructor of a semester that's running has one, and it closes with the semester. */
export async function openTeaching<T>(path: string, load: (db: Db, manager: Manager, user: CurrentSession["user"]) => Promise<T>): Promise<T> {
  const { user } = await requireUser(path);
  const data = await withViewer(async (_session, db) => {
    const manager = await loadManager(db, user.id);
    // Without the staff's own permissions: here it's only about what they teach.
    return manager && manager.teaches.length > 0 ? { page: await load(db, { ...manager, staffRoles: [], extraPermissions: [] }, user) } : null;
  });
  if (!data) forbidden();
  return data.page;
}
