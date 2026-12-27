// Who is in the program now: fellows and staff, and whoever is a TA or an
// instructor in a cohort that's still going. There's no account role for TAs, so
// one of those can be an alum or a mentor. They get the Homework link and the
// design system.

import { cache } from "react";
import { forbidden } from "next/navigation";

import { isDroppedOut } from "@/lib/cohorts/dropped";
import { readRuntimeEnv } from "@/lib/env";
import { inProgram, loadHomeworkViewer } from "@/lib/homework/access";
import { isOnStaff } from "@/lib/permissions";
import { runnerChecksOn } from "./runner-checks";
import { getSession, requireUser, withViewer } from "./session";

/** The person who's asking. Once for each request, because the menu and the page both need it. */
export const isInProgram = cache(async (): Promise<boolean> => {
  const session = await getSession();
  if (!session) return false;
  if (isOnStaff(session.user)) return true;
  return withViewer(async (viewer, db) => {
    if (!viewer) return false;
    if (viewer.user.roles.includes("FELLOW") && !(await isDroppedOut(db, viewer.user.id))) return true;
    return inProgram(viewer.user.roles, await loadHomeworkViewer(db, viewer.user));
  });
});

/** For the design system: sign-in when signed out, and a 403 for everyone who isn't in the program. */
export async function requireProgram(next: string): Promise<void> {
  await requireUser(next);
  if (!(await isInProgram())) forbidden();
}

/** The code runner's own pages, which the browser checks also open without a database. */
export async function requireProgramOrChecks(next: string): Promise<void> {
  if (!runnerChecksOn(await readRuntimeEnv())) await requireProgram(next);
}
