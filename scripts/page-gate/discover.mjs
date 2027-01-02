// Finds the routes under app/ and checks them against the expectation tables.
// Pages are every page.tsx; route handlers are every route.ts. Folders that
// start with "_" or "@" are private or parallel slots and are skipped, and
// "(group)" folders do not add a URL segment (the App Router rules).

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { UNKNOWN_URL, VIEWER_IDS } from "./expect.mjs";
import { COMBOS } from "./config.mjs";

const PAGE_FILE = /^page\.(tsx|ts|jsx|js)$/;
const ROUTE_FILE = /^route\.(tsx|ts|jsx|js)$/;
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

/** Exported HTTP method handlers in a route file. */
export function discoverMethods(source) {
  const found = new Set();
  const pattern = new RegExp(`export\\s+(?:async\\s+)?function\\s+(${METHODS.join("|")})\\b|export\\s+const\\s+(${METHODS.join("|")})\\b`, "g");
  for (const match of source.matchAll(pattern)) found.add(match[1] ?? match[2]);
  return [...found].sort();
}

/** URL pattern for a list of folder names: "/people/[id]", "/api/avatars/[...key]". */
function toPattern(segments) {
  return segments.length === 0 ? "/" : `/${segments.join("/")}`;
}

/** Walks appDir and returns { pages: [{pattern, file}], apis: [{pattern, file, methods}] }. */
export function discoverRoutes(appDir) {
  const pages = [];
  const apis = [];

  function walk(dir, segments) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith("_") || entry.name.startsWith("@")) continue;
        const isGroup = entry.name.startsWith("(") && entry.name.endsWith(")");
        walk(full, isGroup ? segments : [...segments, entry.name]);
      } else if (PAGE_FILE.test(entry.name)) {
        pages.push({ pattern: toPattern(segments), file: full });
      } else if (ROUTE_FILE.test(entry.name)) {
        apis.push({ pattern: toPattern(segments), file: full, methods: discoverMethods(readFileSync(full, "utf8")) });
      }
    }
  }

  if (existsSync(appDir)) walk(appDir, []);
  pages.sort((a, b) => a.pattern.localeCompare(b.pattern));
  apis.sort((a, b) => a.pattern.localeCompare(b.pattern));
  return { pages, apis };
}

/** Whether a concrete path (query string ignored) matches a route pattern. */
export function matchesPattern(pattern, path) {
  const bare = path.split("?")[0];
  if (pattern === "/") return bare === "/";
  // "[[...slug]]" is the folder's own page too, so it can add nothing, and the slash before it goes with it.
  const parts = pattern.split("/").slice(1).map((segment) => {
    if (/^\[\[\.\.\.\w+\]\]$/.test(segment)) return "(?:/.+)?";
    if (/^\[\.\.\.\w+\]$/.test(segment)) return "/.+";
    if (/^\[\w+\]$/.test(segment)) return "/[^/]+";
    return `/${segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
  });
  return new RegExp(`^${parts.join("")}$`).test(bare);
}

/**
 * Checks that every discovered route has expectations and that every
 * expectation points at a discovered route. Returns a list of problems (empty
 * when the tables are complete).
 */
export function validateExpectations({ pageRoutes, apiRoutes, pages, apis, combos = COMBOS }) {
  const problems = [];
  const pageKeys = new Set(pageRoutes.map((route) => route.pattern));

  for (const route of pageRoutes) {
    if (!pages[route.pattern]) {
      problems.push(`page ${route.pattern} (${route.file}) has no expectation: add an entry for "${route.pattern}" to scripts/page-gate/expectations.mjs`);
    }
  }
  for (const key of Object.keys(pages)) {
    if (key === UNKNOWN_URL) continue;
    if (!pageKeys.has(key)) problems.push(`expectation "${key}" matches no page under app/ (renamed or removed?)`);
  }
  for (const [key, entry] of Object.entries(pages)) {
    if (key !== UNKNOWN_URL && !pageKeys.has(key)) continue;
    if (!entry.variants?.length) problems.push(`expectation "${key}" has no variants`);
    for (const variant of entry.variants ?? []) {
      const label = `${key} (${variant.name ?? "unnamed"})`;
      if (typeof variant.path !== "string") problems.push(`${label}: variant has no path`);
      else if (key !== UNKNOWN_URL && !matchesPattern(key, variant.path)) problems.push(`${label}: path ${variant.path} does not match ${key}`);
      for (const combo of variant.matrix ?? ["desktop-light"]) {
        if (!combos[combo]) problems.push(`${label}: unknown viewport/theme "${combo}"`);
      }
      for (const viewer of VIEWER_IDS) {
        if (!variant.expect?.[viewer]) problems.push(`${label}: no expectation for viewer "${viewer}"`);
      }
    }
  }

  const apiKeys = new Set();
  for (const route of apiRoutes) {
    for (const method of route.methods) {
      apiKeys.add(`${method} ${route.pattern}`);
      const covered = apis.some((check) => check.route === route.pattern && check.method === method);
      if (!covered) problems.push(`${method} ${route.pattern} (${route.file}) has no API check: add one to scripts/page-gate/expectations.mjs`);
    }
  }
  for (const check of apis) {
    const label = `${check.method} ${check.route}`;
    if (!apiKeys.has(`${check.method} ${check.route}`)) problems.push(`API check ${label} matches no route handler method under app/`);
    else if (!matchesPattern(check.route, check.path)) problems.push(`API check ${label}: path ${check.path} does not match the route`);
    for (const viewer of VIEWER_IDS) {
      if (!check.expect?.[viewer]) problems.push(`API check ${label}: no expectation for viewer "${viewer}"`);
    }
  }
  return problems;
}

/** One job per (route variant, viewer, viewport/theme). */
export function buildPageJobs(pages) {
  const jobs = [];
  for (const [key, entry] of Object.entries(pages)) {
    for (const variant of entry.variants) {
      for (const combo of variant.matrix ?? ["desktop-light"]) {
        for (const viewer of VIEWER_IDS) {
          jobs.push({ route: key, name: variant.name, path: variant.path, viewer, combo, expect: variant.expect[viewer] });
        }
      }
    }
  }
  return jobs;
}

/** How a page is checked for accessibility: on the first of these that it's opened on, as the first of these who may open it. */
const AXE_COMBOS = ["desktop-light", "mobile-light", "desktop-dark", "mobile-dark"];
const AXE_VIEWERS = ["fellow", "staff", "partner", "signed-out"];
const axeTurn = ({ viewer, combo }) => AXE_COMBOS.indexOf(combo) * AXE_VIEWERS.length + AXE_VIEWERS.indexOf(viewer);

/** Marks one visit of each page for the accessibility check. Every visit would find the same again. */
export function markForAxe(jobs) {
  const chosen = new Map();
  for (const job of jobs) {
    if (job.expect.kind !== "page") continue;
    const key = `${job.route} ${job.name}`;
    const before = chosen.get(key);
    if (!before || axeTurn(job) < axeTurn(before)) chosen.set(key, job);
  }
  const marked = new Set(chosen.values());
  return jobs.map((job) => (marked.has(job) ? { ...job, axe: true } : job));
}

/** One job per API check and viewer. */
export function buildApiJobs(apis) {
  return apis.flatMap((check) =>
    VIEWER_IDS.map((viewer) => ({
      route: check.route,
      method: check.method,
      path: check.path,
      viewer,
      expect: check.expect[viewer],
    })),
  );
}

/**
 * One part of the jobs, for checking them on several computers at once. Each job is in exactly one part.
 * It deals out the jobs of each viewer and viewport/theme in turn, so every part takes about as long.
 */
export function takePart(jobs, { number, of }) {
  const dealt = new Map();
  return jobs.filter(({ viewer, combo = "" }) => {
    const key = `${viewer}|${combo}`;
    const turn = dealt.get(key) ?? 0;
    dealt.set(key, turn + 1);
    return turn % of === number - 1;
  });
}

/** "2/3" is the second of three parts. */
export function parsePart(text) {
  const [, number, of] = /^(\d+)\/(\d+)$/.exec(text ?? "")?.map(Number) ?? [];
  if (!number || number > of) throw new Error(`--part ${text} should look like 2/3, the second of three parts`);
  return { number, of };
}
