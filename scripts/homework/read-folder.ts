// Finds problem folders on disk: every folder with a problem.md in it.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { isImportFile, type ProblemFolder } from "../../lib/homework/problem-files";

export function readProblemFolders(root: string): ProblemFolder[] {
  const found: ProblemFolder[] = [];

  function walk(dir: string) {
    const entries = readdirSync(dir, { withFileTypes: true });
    if (entries.some((entry) => entry.isFile() && entry.name === "problem.md")) {
      const files: Record<string, string> = {};
      for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
        const path = join(entry.parentPath, entry.name);
        const name = relative(dir, path).split(sep).join("/");
        if (entry.isFile() && isImportFile(name)) files[name] = readFileSync(path, "utf8");
      }
      found.push({ folder: relative(root, dir).split(sep).join("/"), files });
      return;
    }
    for (const entry of entries) if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules") walk(join(dir, entry.name));
  }

  walk(root);
  return found.sort((a, b) => a.folder.localeCompare(b.folder));
}
