#!/usr/bin/env node
// Finds what the open PRs at a commit change about protected code, and writes it down for
// answer.mjs. Runs with main's files and a token that can only read (docs/protected-code.md).
//
//   PULL=<number> or SHA=<commit>, GITHUB_TOKEN, GITHUB_REPOSITORY and GITHUB_OUTPUT

import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import ts from "typescript";
import { compare } from "./compare.mjs";
import { gitReader } from "./git.mjs";
import { githubClient } from "./github.mjs";
import { readOwners } from "./owners.mjs";
import { SCHEMA } from "./tables.mjs";

const { PULL, SHA, GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_API_URL: base, GITHUB_OUTPUT: output } = process.env;
const MAIN = "main";
/** Enough to read, and small enough to hand over to the next job. */
const AT_MOST = 100;
const shorten = (finding) => Object.fromEntries(Object.entries(finding).map(([key, value]) => [key, typeof value === "string" ? value.slice(0, 200) : value]));

const github = githubClient({ repo, token, base });
// Only main counts. A status belongs to a commit, so an answer for a PR into another branch,
// which may have the protected part already, would also open the way into main.
const pulls = PULL ? [await github.pull(Number(PULL))].filter(({ isOpen, into }) => isOpen && into === MAIN) : (await github.openPulls(MAIN)).filter(({ sha }) => sha === SHA);

const git = gitReader(process.cwd());
const main = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const owners = readOwners(readFileSync(".github/CODEOWNERS", "utf8"));
const schema = readFileSync(SCHEMA, "utf8");

const reports = pulls.map(({ number }) => {
  execFileSync("git", ["fetch", "--quiet", "--no-tags", "origin", `refs/pull/${number}/head`], { stdio: "inherit" });
  const head = execFileSync("git", ["rev-parse", "FETCH_HEAD"], { encoding: "utf8" }).trim();
  const from = git.mergeBase(main, head);
  const changes = git.changesBetween(from, head);
  const findings = compare(ts, { base: git.filesAt(from), head: git.filesAt(head), changes, owners, schema });
  const sharesCode = changes.some(({ path, from: before }) => [path, before].some((file) => file !== null && owners.isShared(file)));
  console.log(`#${number} at ${head.slice(0, 7)}: ${findings.length} findings`);
  return { number, sha: head, sharesCode, count: findings.length, findings: findings.sort((one, other) => (one.kind === "file") - (other.kind === "file")).slice(0, AT_MOST).map(shorten) };
});
if (pulls.length === 0) console.log(`No open pull request into ${MAIN} at this commit.`);

if (output) appendFileSync(output, `reports=${JSON.stringify(reports)}\n`);
