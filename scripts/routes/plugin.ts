// Vite plugin that gives the Worker the patterns of its own pages and route
// handlers, as __APP_ROUTES__. lib/observability/usage.ts counts by them, so a new page is
// counted without adding it to a list. __APP_VERSION__ is the commit it was built from, for the logs.

import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { Plugin } from "vite";

import type { AppRoutes } from "../../lib/observability/usage";

const APP = fileURLToPath(new URL("../../app", import.meta.url));

/** /people/[id] for app/people/[id]/page.tsx. A folder in brackets, like (public), isn't in the address. */
export function appRoutes(folder = APP): AppRoutes {
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).map((file) => file.replaceAll("\\", "/"));
  const of = (name: RegExp) =>
    files.flatMap((file) => (name.test(file) ? [`/${file.split("/").slice(0, -1).filter((part) => !/^\(.*\)$/.test(part)).join("/")}`] : [])).sort();
  return { pages: of(/(^|\/)page\.tsx?$/), handlers: of(/(^|\/)route\.tsx?$/) };
}

/** The commit: from CI, or from git, or "unknown" in a copy without git. */
export function appVersion(sha = process.env.GITHUB_SHA): string {
  try {
    return (sha || execFileSync("git", ["rev-parse", "HEAD"], { cwd: APP, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).trim().slice(0, 7);
  } catch {
    return "unknown";
  }
}

export const routes = (): Plugin => ({ name: "ctp:routes", config: () => ({ define: { __APP_ROUTES__: JSON.stringify(appRoutes()), __APP_VERSION__: JSON.stringify(appVersion()) } }) });
