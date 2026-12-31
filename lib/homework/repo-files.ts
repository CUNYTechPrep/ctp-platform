// Finds the problems in a homework repo: every folder with a problem.md in it. Pure, so the command that reads a disk
// and the platform that reads a repo find the same ones.
//
// A repo for one semester has homework.json at its top, and its folders start with the week. Without that file
// the semester is the first folder, so one folder can have more than one semester, like examples/homework.

import { z } from "zod";

import { isNotebookPath } from "./notebook";
import { isDataPath, isImportFile, type ProblemFolder } from "./problem-files";
import { STARTER_ZIP } from "./starter-zip";

export const SEMESTER_FILE = "homework.json";
const SEMESTER = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const semesterSchema = z.object({ semester: z.string().regex(SEMESTER) }).strict();

/** The semester a repo is for. Null when the file can't be read. */
export function readSemesterFile(text: string): string | null {
  try {
    return semesterSchema.parse(JSON.parse(text)).semester;
  } catch {
    return null;
  }
}

export type FoundProblem = { folder: string; files: { name: string; path: string }[] };

/** `paths` are from the top of the repo, with slashes. A half-written folder without a problem.md is left out, so it can wait. */
export function findProblems(paths: readonly string[], semester: string | null): FoundProblem[] {
  const tops = paths.flatMap((path) => (path.endsWith("/problem.md") ? [path.slice(0, -"problem.md".length)] : []));
  // A problem.md further down in a problem's folder isn't another problem.
  const folders = tops.filter((top) => !tops.some((other) => other !== top && top.startsWith(other)));
  return folders
    .map((top) => ({
      folder: `${semester === null ? "" : `${semester}/`}${top.slice(0, -1)}`,
      files: paths.filter((path) => path.startsWith(top)).map((path) => ({ name: path.slice(top.length), path })).filter(({ name }) => isImportFile(name) || isDataPath(name) || isNotebookPath(name) || name === STARTER_ZIP),
    }))
    .sort((a, b) => a.folder.localeCompare(b.folder));
}

/** Reads what was found: everything as text, and starter.zip as the bytes it is. */
export function readProblem({ folder, files }: FoundProblem, read: (path: string) => Uint8Array): ProblemFolder {
  const decoder = new TextDecoder();
  const zip = files.find(({ name }) => name === STARTER_ZIP);
  return { folder, files: Object.fromEntries(files.flatMap(({ name, path }) => (name === STARTER_ZIP ? [] : [[name, decoder.decode(read(path))]]))), ...(zip && { starterZip: read(zip.path) }) };
}
