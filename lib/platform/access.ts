// Who may open the platform dashboard: every fellow, because any of them can help with DevOps, the TAs and instructors of
// a semester that isn't over, and staff with `platform.view`, or with `flags.manage`, which is a page of it.

import { forbidden } from "next/navigation";

import { requireUser, withViewer, type CurrentSession } from "@/lib/auth/session";
import { isDroppedOut, teachesOrHelpsNow } from "@/lib/cohorts/dropped";
import { can } from "@/lib/permissions";

/** Signed-out visitors go to the sign-in page, and everyone else gets a 403. That's also a fellow who was dropped, unless they teach or help now. */
export async function openDashboard(next: string): Promise<CurrentSession> {
  const session = await requireUser(next);
  const { user } = session;
  if (can(user, "platform.view") || can(user, "flags.manage")) return session;
  const mayOpen = await withViewer(async (_session, db) => (user.roles.includes("FELLOW") && !(await isDroppedOut(db, user.id))) || (await teachesOrHelpsNow(db, user.id)));
  if (!mayOpen) forbidden();
  return session;
}
