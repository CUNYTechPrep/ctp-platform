#!/usr/bin/env node
// Self-test for the page-error gate. It copies the repo to .gate-selftest/,
// adds the broken fixture pages (fixtures/app) to the copy, builds that copy
// and runs the gate against it. Every fixture must fail with the expected
// reason, and the clean control page must pass. The real app and its build are
// not touched, and the fixtures are never part of the real build.
//
//   pnpm verify:pages:selftest

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { parse } from "dotenv";

import { COPY_SKIP } from "./config.mjs";
import { CASES, FIXTURE_APIS, FIXTURE_PAGES } from "./fixtures/cases.mjs";
import { GateSetupError, runGate } from "./run.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const work = join(root, ".gate-selftest");
const repo = join(work, "repo");

function loadLocalEnv() {
  for (const name of [".env", ".dev.vars"]) {
    const file = join(root, name);
    if (!existsSync(file)) continue;
    for (const [key, value] of Object.entries(parse(readFileSync(file)))) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}

function copyTree(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (from === root && COPY_SKIP.has(entry.name)) continue;
    if (entry.isDirectory()) copyTree(src, dst);
    else if (entry.isFile()) cpSync(src, dst);
  }
}

function copyRepo() {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(repo, { recursive: true });
  copyTree(root, repo);
  symlinkSync(join(root, "node_modules"), join(repo, "node_modules"), "dir");
  // Fixture pages and route handlers go into the copy only.
  cpSync(join(here, "fixtures", "app"), join(repo, "app"), { recursive: true });
}

function buildCopy() {
  const require = createRequire(join(root, "package.json"));
  const viteBin = join(dirname(require.resolve("vite/package.json")), "bin", "vite.js");
  const result = spawnSync(process.execPath, [viteBin, "build"], { cwd: repo, encoding: "utf8" });
  if (result.status !== 0) {
    throw new GateSetupError(`building the fixture copy failed:\n${(result.stdout ?? "")}${result.stderr ?? ""}`.slice(-4000));
  }
}

const isFixture = (pattern) => pattern.includes("gate-fixture");

function verdict(run) {
  const rows = [];
  let allMatched = true;
  for (const c of CASES) {
    const results = run.results.filter((r) => r.route === c.route);
    let matched;
    let detail;
    if (c.pass) {
      matched = results.length > 0 && results.every((r) => r.ok);
      detail = matched ? "all viewers passed" : results.filter((r) => !r.ok).map((r) => r.reasons.join("; ")).join(" | ").slice(0, 200) || "no checks ran";
    } else {
      const reasons = results.filter((r) => !r.ok).flatMap((r) => r.reasons);
      matched = reasons.some((text) => c.reason.test(text));
      detail = matched ? reasons.find((text) => c.reason.test(text)) : `no reason matched ${c.reason}; got: ${reasons.slice(0, 3).join(" | ") || "none"}`;
    }
    allMatched &&= matched;
    rows.push({ label: c.label, route: c.route, matched, detail });
  }
  return { rows, allMatched };
}

async function main() {
  loadLocalEnv();
  copyRepo();
  buildCopy();
  const run = await runGate({
    root: repo,
    pages: FIXTURE_PAGES,
    apis: FIXTURE_APIS,
    include: isFixture,
    reportDir: join(root, "page-gate-report", "selftest"),
    concurrency: 4,
    chromium: process.env.PAGE_GATE_CHROMIUM || undefined,
  });
  const { rows, allMatched } = verdict(run);
  console.log("Page-error gate self-test (fixtures are built only into .gate-selftest/)");
  for (const row of rows) {
    console.log(`  ${row.matched ? "PASS" : "FAIL"}  ${row.label.padEnd(48)} ${row.route}`);
    console.log(`        ${row.detail}`);
  }
  const ok = allMatched && rows.length === CASES.length;
  console.log(ok ? "SELF-TEST PASSED: every fixture failed for its reason, and the control passed." : "SELF-TEST FAILED.");
  console.log(`Full report: ${join(root, "page-gate-report", "selftest", "report.txt")}`);
  process.exitCode = ok ? 0 : 1;
}

main().catch((error) => {
  console.error(`page-error gate self-test could not run: ${error.message}`);
  process.exitCode = 1;
});
