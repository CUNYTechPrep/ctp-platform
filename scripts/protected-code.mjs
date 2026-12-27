#!/usr/bin/env node
// Shows what your branch changes about protected code, before you open a PR (docs/protected-code.md).
//
//   node scripts/protected-code.mjs [origin/main]
//
// It looks at what's committed, and uses the list of protected code on your branch.

import { readFileSync } from "node:fs";
import ts from "typescript";
import { compare } from "./protected-code/compare.mjs";
import { gitReader } from "./protected-code/git.mjs";
import { readOwners } from "./protected-code/owners.mjs";
import { inTerminal } from "./protected-code/words.mjs";

const git = gitReader(process.cwd());
const base = git.mergeBase(process.argv[2] ?? "origin/main", "HEAD");
const owners = readOwners(readFileSync(".github/CODEOWNERS", "utf8"));
const findings = compare(ts, { base: git.filesAt(base), head: git.filesAt("HEAD"), changes: git.changesBetween(base, "HEAD"), owners });
console.log(findings.length === 0 ? "Nothing protected is changed or newly used." : `${inTerminal(findings)}\n\nThis needs a review from ${owners.reviewers.join(" or ")}.`);
