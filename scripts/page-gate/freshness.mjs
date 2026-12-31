// Checks whether dist/ was built from the source as it is now. The gate refuses
// to run on a bundle older than this (see scripts/verify-pages.mjs).

import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export const SOURCE_DIRS = ["content", "docs", "app", "lib", "components", "worker", "public"];
export const SOURCE_FILES = ["proxy.ts"];

/**
 * Newest change time under the source the bundle is built from. A file's own
 * mtime covers edits. Directory mtimes cover adding, renaming and deleting
 * entries: removing a file changes its directory's mtime but not the file's, so
 * a deletion after the build would otherwise go unnoticed.
 */
export function newestSourceTime(root, dirs = SOURCE_DIRS, files = SOURCE_FILES) {
  let newest = 0;
  const walk = (path) => {
    newest = Math.max(newest, statSync(path).mtimeMs);
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const full = join(path, entry.name);
      if (entry.isDirectory()) walk(full);
      else newest = Math.max(newest, statSync(full).mtimeMs);
    }
  };
  for (const dir of dirs) walk(join(root, dir));
  for (const file of files) newest = Math.max(newest, statSync(join(root, file)).mtimeMs);
  return newest;
}

/** Why the bundle in dist/ can't be checked, or null when it can. */
export function bundleProblem(root) {
  const built = join(root, "dist", "server", "wrangler.json");
  if (!existsSync(built)) return "dist/server/wrangler.json is missing. Build the bundle first: pnpm build:bundle";
  if (newestSourceTime(root) > statSync(built).mtimeMs) return "dist/ is older than the source under app/, lib/ or components/. Rebuild first: pnpm build:bundle (or pnpm build, which also runs the gate).";
  return null;
}
