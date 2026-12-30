// Who is in the program now: fellows and staff, and whoever is a TA or an
// instructor in a cohort that's still going. There's no account role for TAs, so
// one of those can be an alum or a mentor. They get the Homework link, and the
// development help when the platform runs on their own computer.

import { cache } from "react";
import { forbidden, notFound } from "next/navigation";

import { docsTracks } from "@/lib/class-docs/access";
import { hasSyllabus, inMenu } from "@/lib/class-docs/files";
import { isDroppedOut } from "@/lib/cohorts/dropped";
import { readRuntimeEnv } from "@/lib/env";
import { hasHomework, inProgram, loadHomeworkViewer } from "@/lib/homework/access";
import { isOnStaff } from "@/lib/permissions";
import { runnerChecksOn } from "./runner-checks";
import { getSession, requireUser, withViewer } from "./session";
import { runsLocally } from "./sign-in-options";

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

/** Which of the class pages someone gets a link to: the ones that have something for them, or that say when they will. Once for each request. */
export const classPages = cache(async (): Promise<{ homework: boolean; docs: boolean }> => {
  const session = await getSession();
  if (!session) return { homework: false, docs: false };
  return withViewer(async (current, db) => {
    if (!current) return { homework: false, docs: false };
    const viewer = await loadHomeworkViewer(db, current.user);
    const homework = hasHomework(current.user.roles, viewer);
    // The staff of a track read the class docs of its sections, also without a section of their own. Nobody gets a link while there's no syllabus for them.
    const tracks = docsTracks(viewer, current.user);
    return { homework, docs: homework ? inMenu(tracks) : isOnStaff(current.user) && tracks.some(hasSyllabus) };
  });
});

/**
 * For the development help and the design system: not found unless the platform runs on
 * your own computer. There, sign-in when signed out, and a 403 for everyone who isn't in the program.
 */
export async function requireDevelopmentHelp(next: string): Promise<void> {
  if (!(await runsLocally())) notFound();
  await requireUser(next);
  if (!(await isInProgram())) forbidden();
}

/** The code runner's own pages, which the browser checks also open without a database. */
export async function requireDevelopmentHelpOrChecks(next: string): Promise<void> {
  if (!runnerChecksOn(await readRuntimeEnv())) await requireDevelopmentHelp(next);
}
