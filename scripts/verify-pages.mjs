#!/usr/bin/env node
// Page-error gate. Runs the built Worker (dist/, from `pnpm build:bundle`) and
// visits every page in Chromium as each viewer. Fails on console errors,
// uncaught page errors, hydration errors, failed or unexpected requests, error
// boundaries, unexpected not-found pages, wrong statuses or redirects, and a
// page that can't take a whole class at once.
//
//   node scripts/verify-pages.mjs [--only <text>] [--part <n>/<of>] [--concurrency <n>]
//
// `pnpm build` runs this after the bundle. See docs/page-error-gate.md.

import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { loadLocalEnv } from "./page-gate/env.mjs";
import { newestSourceTime } from "./page-gate/freshness.mjs";
import { parsePart } from "./page-gate/discover.mjs";
import { CROWD } from "./page-gate/crowd.mjs";
import { APIS, PAGES } from "./page-gate/expectations.mjs";
import { GateSetupError, runGate } from "./page-gate/run.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const args = { only: "", part: { number: 1, of: 1 }, concurrency: Number(process.env.PAGE_GATE_CONCURRENCY ?? 4) };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--only") args.only = argv[++i] ?? "";
    else if (argv[i] === "--part") args.part = parsePart(argv[++i]);
    else if (argv[i] === "--concurrency") args.concurrency = Number(argv[++i]);
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  if (!Number.isInteger(args.concurrency) || args.concurrency < 1) throw new Error("--concurrency must be a positive integer");
  return args;
}

async function main() {
  loadLocalEnv(root);
  const args = parseArgs(process.argv.slice(2));
  if (!existsSync(join(root, "dist", "server", "wrangler.json"))) {
    throw new GateSetupError("dist/server/wrangler.json is missing. Build the bundle first: pnpm build:bundle");
  }
  const builtAt = statSync(join(root, "dist", "server", "wrangler.json")).mtimeMs;
  if (newestSourceTime(root) > builtAt) {
    throw new GateSetupError("dist/ is older than the source under app/, lib/ or components/. Rebuild first: pnpm build:bundle (or pnpm build, which also runs the gate).");
  }
  const log = (line) => console.log(`[page-gate] ${line}`);
  const run = await runGate({
    root,
    pages: PAGES,
    apis: APIS,
    crowd: CROWD,
    only: args.only,
    part: args.part,
    concurrency: args.concurrency,
    reportDir: join(root, "page-gate-report"),
    chromium: process.env.PAGE_GATE_CHROMIUM || undefined,
    log,
  });
  console.log(run.text);
  console.log(`[page-gate] report: ${join(root, "page-gate-report", "report.txt")}`);
  process.exitCode = run.ok ? 0 : 1;
}

main().catch((error) => {
  const label = error instanceof GateSetupError ? "page-error gate could not run" : "page-error gate error";
  console.error(`${label}: ${error.message}`);
  process.exitCode = 1;
});
