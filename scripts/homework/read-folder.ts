// Finds problem folders on disk: every folder with a problem.md in it.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { ProblemFolder } from "../../lib/homework/problem-files";
import { findProblems, readSemesterFile, SEMESTER_FILE } from "../../lib/homework/repo-files";

export function readProblemFolders(root: string): ProblemFolder[] {
  const paths: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = `${dir}${entry.name}`;
      if (entry.isFile()) paths.push(path);
      else if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules") walk(`${path}/`);
    }
  };
  walk("");
  const file = join(root, SEMESTER_FILE);
  const semester = existsSync(file) ? readSemesterFile(readFileSync(file, "utf8")) : null;
  if (semester === null && existsSync(file)) throw new Error(`${SEMESTER_FILE} should look like { "semester": "spring-2027" }.`);
  return findProblems(paths, semester).map(({ folder, files }) => ({ folder, files: Object.fromEntries(files.map(({ name, path }) => [name, readFileSync(join(root, path), "utf8")])) }));
}
