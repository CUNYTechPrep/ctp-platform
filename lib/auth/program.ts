// Who is in the program now: fellows and staff, and whoever is a TA or an
// instructor in a cohort that's still going. There's no account role for TAs, so
// one of those can be an alum or a mentor. They get the Homework link, and the
// development help when the platform runs on their own computer.

import { cache } from "react";
import { forbidden, notFound } from "next/navigation";

import { docsTracks } from "@/lib/class-docs/access";
import { hasSyllabus, inMenu } from "@/lib/class-docs/files";
import { readRuntimeEnv } from "@/lib/env";
import { inProgram, loadHomeworkViewer } from "@/lib/homework/access";
import { can, fellowsOf, isOnStaff, TRACKS } from "@/lib/permissions";
import { runnerChecksOn } from "./runner-checks";
import { getSession, requireUser, withViewer } from "./session";
import { runsLocally } from "./sign-in-options";

/** The person who's asking. Once for each request, because the menu and the page both need it. */
const loadProgram = cache(async (): Promise<{ inProgram: boolean; classDocs: boolean }> => {
  const session = await getSession();
  if (!session) return { inProgram: false, classDocs: false };
  const onStaff = isOnStaff(session.user);
  // Without asking the database, for most of the staff.
  if (onStaff && TRACKS.some((track) => hasSyllabus(track) && can(session.user, fellowsOf(track)))) return { inProgram: true, classDocs: true };
  return withViewer(async (viewer, db) => {
    if (!viewer) return { inProgram: onStaff, classDocs: false };
    const reader = await loadHomeworkViewer(db, viewer.user);
    const isIn = onStaff || inProgram(viewer.user.roles, reader);
    return { inProgram: isIn, classDocs: isIn && inMenu(docsTracks(reader, viewer.user)) };
  });
});
export const isInProgram = async (): Promise<boolean> => (await loadProgram()).inProgram;
/** Who gets a link to the class docs: the program, but not someone whose only track has no syllabus yet. The pages ask lib/class-docs/access.ts themselves. */
export const hasClassDocs = async (): Promise<boolean> => (await loadProgram()).classDocs;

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
