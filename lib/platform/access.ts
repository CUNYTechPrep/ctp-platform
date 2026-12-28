// Who may open the platform dashboard: every fellow, because any of them can help with DevOps, and staff with `platform.view`.

import { forbidden } from "next/navigation";

import { requireUser, withViewer, type CurrentSession } from "@/lib/auth/session";
import { isDroppedOut } from "@/lib/cohorts/dropped";
import { can } from "@/lib/permissions";

/** Signed-out visitors go to the sign-in page, and everyone else gets a 403. That's also a fellow who was dropped. */
export async function openDashboard(next: string): Promise<CurrentSession> {
  const session = await requireUser(next);
  const { user } = session;
  if (can(user, "platform.view")) return session;
  if (!user.roles.includes("FELLOW") || (await withViewer((_session, db) => isDroppedOut(db, user.id)))) forbidden();
  return session;
}
