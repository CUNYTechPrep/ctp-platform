// Who is in the program now: fellows and staff, and whoever is a TA or an
// instructor in a cohort that's still going. There's no account role for TAs, so
// one of those can be an alum or a mentor. They get the Homework link, and the
// development help when the platform runs on their own computer.

import { cache } from "react";
import { forbidden, notFound } from "next/navigation";

import { docsTracks } from "@/lib/class-docs/access";
import { hasSyllabus, inMenu } from "@/lib/class-docs/files";
import { readRuntimeEnv } from "@/lib/env";
import { hasHomework, inProgram, loadHomeworkViewer } from "@/lib/homework/access";
import { isOnStaff } from "@/lib/permissions";
import { runnerChecksOn } from "./runner-checks";
import { getSession, requireUser, withViewer } from "./session";
import { runsLocally } from "./sign-in-options";

const NOBODY = { inProgram: false, homework: false, docs: false };

/** The person who's asking. Once for each request, because the menu and the page both need it. One read for all of it: when a whole class opens a page at once, a connection more for each of them is too many for the database. */
const loadProgram = cache(async (): Promise<typeof NOBODY> => {
  const session = await getSession();
  if (!session) return NOBODY;
  return withViewer(async (current, db) => {
    if (!current) return { ...NOBODY, inProgram: isOnStaff(session.user) };
    const viewer = await loadHomeworkViewer(db, current.user);
    const onStaff = isOnStaff(current.user);
    const homework = hasHomework(current.user.roles, viewer);
    // The staff of a track read the class docs of its sections, also without a section of their own. Nobody gets a link while there's no syllabus for them.
    const tracks = docsTracks(viewer, current.user);
    return { inProgram: onStaff || inProgram(current.user.roles, viewer), homework, docs: homework ? inMenu(tracks) : onStaff && tracks.some(hasSyllabus) };
  });
});
export const isInProgram = async (): Promise<boolean> => (await loadProgram()).inProgram;
/** Which of the class pages someone gets a link to: the ones that have something for them, or that say when they will. */
export const classPages = async (): Promise<{ homework: boolean; docs: boolean }> => {
  const { homework, docs } = await loadProgram();
  return { homework, docs };
};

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
