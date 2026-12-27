// Finds problem folders on disk: every folder with a problem.md in it.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { IMPORT_FILES, type ProblemFolder } from "../../lib/homework/problem-files";

export function readProblemFolders(root: string): ProblemFolder[] {
  const found: ProblemFolder[] = [];
  const read = (dir: string, name: string) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : null);

  function walk(dir: string) {
    const entries = readdirSync(dir, { withFileTypes: true });
    if (entries.some((entry) => entry.isFile() && entry.name === "problem.md")) {
      const files: Record<string, string> = {};
      for (const name of IMPORT_FILES) {
        const text = read(dir, name);
        if (text !== null) files[name] = text;
      }
      found.push({ folder: relative(root, dir).split(sep).join("/"), files });
      return;
    }
    for (const entry of entries) if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules") walk(join(dir, entry.name));
  }

  walk(root);
  return found.sort((a, b) => a.folder.localeCompare(b.folder));
}
