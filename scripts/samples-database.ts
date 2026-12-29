// Gets the database ready that a fellow works with as a made-up person on staging (lib/staging/samples.ts, docs/auth.md). It's
// next to staging's own, on the same server: made when it isn't there, then migrated and seeded. The deploy to staging runs it.
//
//   SAMPLES_DATABASE=staging pnpm db:samples

import "dotenv/config";
import { spawnSync } from "node:child_process";

import { Client } from "pg";

import { createNodeClient } from "../lib/db-node";
import { decideSeed } from "../lib/dev-data/seed-guard";
import { samplesUrl } from "../lib/staging/samples";

const own = process.env.DATABASE_URL;
if (!own) throw new Error("DATABASE_URL is not set.");
if (process.env.SAMPLES_DATABASE !== "staging") throw new Error("Only for staging: set SAMPLES_DATABASE=staging (docs/deploys.md).");

// The seed has been in staging's own database since before anyone signed in. Production's never had it.
const db = createNodeClient(own);
const people = await db.user.findMany({ select: { email: true, createdAt: true } }).finally(() => db.$disconnect());
if (people.length === 0 || !decideSeed(people, { staging: true }).ok) throw new Error("This doesn't look like staging's database, so nothing was made next to it. Check DATABASE_URL.");

const theirs = samplesUrl(own);
const name = decodeURIComponent(new URL(theirs).pathname.slice(1));
const server = new Client({ connectionString: own });
await server.connect();
try {
  const { rowCount } = await server.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
  if (rowCount === 0) await server.query(`CREATE DATABASE ${server.escapeIdentifier(name)}`);
} finally {
  await server.end();
}

// Without SEED_STAGING, the seed refuses a database with even one real person in it.
const { SEED_STAGING: _, ...rest } = process.env;
for (const step of ["db:deploy", "db:seed"]) {
  const { status } = spawnSync("pnpm", [step], { stdio: "inherit", env: { ...rest, DATABASE_URL: theirs } });
  if (status !== 0) process.exit(status ?? 1);
}
