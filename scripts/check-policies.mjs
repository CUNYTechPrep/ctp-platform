#!/usr/bin/env node
// Tests the rules in policy/, and then checks our settings with them (docs/deployment-checks.md).
//
//   pnpm check:policies
//
// Uses Conftest if you have it, and Docker if you don't. CI runs this file too, with Docker.

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const IMAGE = "openpolicyagent/conftest:v0.71.1@sha256:0e77cdf7c1fcde035f3c579e4aaa6664ee2a8be5777eaa9af9f520cdd02280c0";
const ROOT = fileURLToPath(new URL("..", import.meta.url));

const works = (command, args) => spawnSync(command, args, { stdio: "ignore" }).status === 0;
const start = works("conftest", ["--version"])
  ? ["conftest"]
  : works("docker", ["info"])
    ? ["docker", "run", "--rm", "--network", "none", "--volume", `${ROOT}:/project:ro`, IMAGE]
    : null;
if (start === null) {
  console.error("This needs Conftest or Docker. How to get Conftest: docs/deployment-checks.md");
  process.exit(1);
}

const [command, ...before] = start;
const strict = ["--strict", "--show-builtin-errors"];
const passed = [
  ["The rules' own tests", "verify"],
  // Each package in policy/ belongs to one kind of file.
  ["wrangler.jsonc", "test", "--namespace", "wrangler", "wrangler.jsonc"],
  [".github/workflows", "test", "--namespace", "workflows", ".github/workflows"],
].map(([title, ...args]) => {
  console.log(`\n${title}`);
  return spawnSync(command, [...before, ...args, ...strict], { cwd: ROOT, stdio: "inherit" }).status === 0;
});
process.exit(passed.every(Boolean) ? 0 : 1);
