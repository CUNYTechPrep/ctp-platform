#!/usr/bin/env node
// CI check for a PR's migration changes (docs/migrations.md):
//   node scripts/check-migrations.mjs <base-ref>
// Needs the base ref fetched (for example origin/main). Exits 1 with the
// problems when a PR edits or removes an applied migration, adds a file that
// isn't migration.sql, or adds a migration that sorts before one on the base.

import { execFileSync } from "node:child_process";
import { migrationProblems } from "./migrations/rules.mjs";

const base = process.argv[2];
if (!base) {
  console.error("usage: node scripts/check-migrations.mjs <base-ref>");
  process.exit(2);
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

const baseMigrations = git("ls-tree", "--name-only", `${base}:prisma/migrations`)
  .split("\n")
  .filter((name) => /^\d{14}_/.test(name));

const changes = git("diff", "--name-status", "--find-renames", `${base}...HEAD`, "--", "prisma/migrations")
  .split("\n")
  .filter(Boolean)
  .map((line) => {
    const parts = line.split("\t");
    // Renames list the old and new path; the old one is the one that matters for "edited".
    return { status: parts[0], path: parts[1] };
  });

const problems = migrationProblems({ baseMigrations, changes });
if (problems.length) {
  console.error("Migration check failed:");
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}
console.log(`Migration check passed (${changes.length} change(s) under prisma/migrations).`);
