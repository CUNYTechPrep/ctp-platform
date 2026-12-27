// Runs once before the unit tests (vitest.config.ts), and the tests start with the
// DATABASE_URL it leaves, which wins over the one in .env. Makes the tests' own
// database when it isn't there, and brings it up to date. Tests that need no
// database still run without one.

import "dotenv/config";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

import { testDatabase } from "./name";

const root = fileURLToPath(new URL("../../", import.meta.url));
const ALREADY_THERE = new Set(["42P04", "23505"]);

async function make({ url, name }: { url: string; name: string }) {
  const server = new URL(url);
  server.pathname = "/postgres";
  const client = new pg.Client({ connectionString: server.toString(), connectionTimeoutMillis: 5_000 });
  try {
    await client.connect();
    const { rowCount } = await client.query("select 1 from pg_database where datname = $1", [name]);
    // Another run can make it at the same moment.
    if (!rowCount) await client.query(`create database ${client.escapeIdentifier(name)}`).catch((error: { code?: string }) => { if (!ALREADY_THERE.has(error.code ?? "")) throw error; });
    // Postgres can compile a long query before it runs it. How long a query seems depends on what it last counted in the
    // tables, and tests fill and empty those all the time. So a search that takes a millisecond sometimes took seconds, and
    // the tests that search for people ran out of time. It's only for speed, so it can stay on where it can't be turned off.
    await client.query(`alter database ${client.escapeIdentifier(name)} set jit = off`).catch(() => {});
  } finally {
    await client.end().catch(() => {});
  }
}

export default async function setup() {
  const database = testDatabase(process.env.DATABASE_URL);
  // Empty when there can't be one, and then the tests that need it say so.
  process.env.DATABASE_URL = database && "url" in database ? database.url : "";
  if (!database) return;
  if ("problem" in database) {
    console.warn(`\nThe tests that need a database will fail. ${database.problem} Tests only write to one on this computer (docs/data-model.md).\n`);
    return;
  }
  try {
    await make(database);
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    console.warn(`\nThe tests that need a database will fail. ${database.name} can't be opened or made: ${code ?? message}\n`);
    return;
  }
  const prisma = join(dirname(createRequire(join(root, "package.json")).resolve("prisma/package.json")), "build/index.js");
  const { status, stdout, stderr } = spawnSync(process.execPath, [prisma, "migrate", "deploy"], { cwd: root, encoding: "utf8", env: process.env });
  if (status !== 0) throw new Error(`${database.name} couldn't be brought up to date. It only holds test data, so you can drop it and run the tests again.\n${stdout}\n${stderr}`);
}
