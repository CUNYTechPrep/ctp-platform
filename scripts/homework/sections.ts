// Sets the sections, class dates and members of a cohort from a JSON file that
// stays on your computer. This repo is public: never commit a file with real people.
//
//   pnpm homework:sections ~/sections.json            says what it would set
//   pnpm homework:sections ~/sections.json --save     saves it to DATABASE_URL
//
// The file's shape is in docs/homework.md.

import "dotenv/config";
import { readFileSync } from "node:fs";

import { PrismaClient } from "../../generated/prisma-node/client";
import { gitHubAccounts } from "../../lib/auth/github-account";
import type { Db } from "../../lib/auth/store";
import { createAdapter } from "../../lib/db";
import { saveSections, sectionsSchema } from "../../lib/homework/sections";
import { TRACK_LABELS } from "../../lib/permissions";
import { formatClassTime } from "../../lib/homework/weeks";

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith("--"));
if (!file) throw new Error("Say which file to read, for example: pnpm homework:sections ~/sections.json");

const parsed = sectionsSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
if (!parsed.success) {
  for (const issue of parsed.error.issues) console.error(`- ${issue.path.join(".")} ${issue.message}`);
  process.exit(1);
}
for (const { name, classes, members } of parsed.data.sections) {
  const count = (role: string) => members.filter((member) => member.role === role).length;
  console.log(`${name}: ${count("FELLOW")} fellows, ${count("TA")} TAs, ${count("INSTRUCTOR")} instructors`);
  for (const { week, startsAt } of classes) console.log(`  week ${week}: ${formatClassTime(new Date(startsAt))}`);
}

if (!args.includes("--save")) console.log("Nothing saved. Add --save to save it.");
else {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set.");
  const db = new PrismaClient({ adapter: createAdapter(databaseUrl) });
  // With the GitHub app's id and secret in .env, GitHub allows more than 60 lookups an hour.
  const { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: clientSecret } = process.env;
  const findGitHub = gitHubAccounts(clientId && clientSecret ? { clientId, clientSecret } : null);
  const result = await saveSections(db as unknown as Db, parsed.data, { findGitHub }).finally(() => db.$disconnect());
  if (!result.ok) throw new Error(result.message);
  console.log("Saved.");
  if (result.lookedUp.length > 0) console.log("New GitHub accounts. Check that these are the right people:");
  for (const { login, name } of result.lookedUp) console.log(`  ${login}: ${name ?? "no name on GitHub"}`);
  if (result.withoutRole.length > 0) console.log("These places don't count yet. Staff give the role first, on the People page or in an invitation:");
  for (const { login, role, track } of result.withoutRole) console.log(`  ${login}: ${role === "TA" ? "TA" : "Instructor"}, ${TRACK_LABELS[track].toLowerCase()}`);
  if (result.dropped.length > 0) console.log(`Not changed, because they were dropped from the cohort: ${result.dropped.join(", ")}`);
  if (result.leftOut.length > 0) console.log(`Left out, because staff removed their account: ${result.leftOut.join(", ")}`);
}
