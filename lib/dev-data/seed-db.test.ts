// The seed itself, run the way a deploy to staging runs it, on a database made
// for this test beside the one in DATABASE_URL. It proves that a deploy still
// works after people sign in, that their place and work stay, and that a
// database of real people is refused.
import "dotenv/config";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { staffCanSignIn } from "../auth/store";
import { createNodeClient } from "../db-node";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the seed tests (see .env)");

const root = fileURLToPath(new URL("../..", import.meta.url));
const name = `ctp_seed_test_${process.pid}_${Date.now()}`;
const url = new URL(DATABASE_URL);
url.pathname = `/${name}`;
const MINUTE = 60_000;

const admin = new pg.Client({ connectionString: DATABASE_URL });
const sql = new pg.Client({ connectionString: url.href });

/** Runs one of the repo's commands against the new database, and gives back whether it worked and what it said. */
function run(tool: string, args: string[], env: Record<string, string> = {}): Promise<{ ok: boolean; said: string }> {
  const path = createRequire(import.meta.url).resolve(`${tool}/package.json`);
  const { bin } = JSON.parse(readFileSync(path, "utf8")) as { bin: string | Record<string, string> };
  const script = join(dirname(path), typeof bin === "string" ? bin : bin[tool]!);
  // Whoever runs the tests may have these in .env, and they change what the seed does.
  const settings = { SEED_STAGING: "", SEED_ALLOW_REAL_USERS: "", HOMEWORK_DIR: "", ...env };
  return new Promise((resolve) => {
    execFile(process.execPath, [script, ...args], { cwd: root, env: { ...process.env, ...settings, DATABASE_URL: url.href }, maxBuffer: 10_000_000 }, (error, stdout, stderr) => resolve({ ok: !error, said: `${stdout}${stderr}` }));
  });
}
const seed = (env?: Record<string, string>) => run("tsx", ["prisma/seed.ts"], env);
const checkProduction = () => run("tsx", ["scripts/check-production-people.ts"]);

/** Ends the test with what the command said when it didn't go the way it should. */
const expectOk = (result: { ok: boolean; said: string }, ok: boolean) => expect(result.ok, result.said).toBe(ok);

/** Somebody who signed in with their own account. The address can never be a real mailbox, and isn't one the seed takes for made up. */
const signIn = (login: string, when: string) =>
  sql.query(`insert into users (id, name, email, "githubLogin", role, "createdAt", "updatedAt") values ($1, $1, $2, $1, 'FELLOW', now() at time zone 'utc' + $3::interval, now())`, [login, `${login}@ctp.internal`, when]);

beforeAll(async () => {
  await admin.connect();
  await admin.query(`create database "${name}"`);
  await sql.connect();
  const migrated = await run("prisma", ["migrate", "deploy"]);
  if (!migrated.ok) throw new Error(migrated.said);
}, 2 * MINUTE);

afterAll(async () => {
  await sql.end();
  await admin.query(`drop database if exists "${name}" with (force)`);
  await admin.end();
}, MINUTE);

describe("the seed on staging", () => {
  it("fills a new database, which then can't pass for production", async () => {
    expectOk(await checkProduction(), true);
    expectOk(await seed({ SEED_STAGING: "1" }), true);
    const checked = await checkProduction();
    expectOk(checked, false);
    expect(checked.said).toContain("made-up people");
  }, 2 * MINUTE);

  it("leaves the first Admin a way in, and invites no GitHub account by itself", async () => {
    const db = createNodeClient(url.href);
    try {
      // The list for the first Admin ends with the first person on staff who has a GitHub account (lib/auth/store.ts).
      expect(await db.user.count({ where: { role: "STAFF" } })).toBeGreaterThan(0);
      expect(await staffCanSignIn(db)).toBe(false);
      expect(await db.invitation.count({ where: { OR: [{ githubLogin: { not: null } }, { githubId: { not: null } }] } })).toBe(0);
    } finally {
      await db.$disconnect();
    }
  }, MINUTE);

  it("runs again after somebody signed in, and leaves their place and work alone", async () => {
    await signIn("a-tester", "1 second");
    // A real GitHub login can start the way the made-up ones do.
    await signIn("example-tester", "1 second");
    await sql.query(`insert into section_members (id, "sectionId", "githubLogin", "userId", role, "updatedAt") select 'a-tester', id, 'a-tester', 'a-tester', 'FELLOW', now() from sections where slug = 'friday'`);
    await sql.query(`insert into section_members (id, "sectionId", "githubLogin", "userId", role, "interviewPrep", "updatedAt") select 'example-tester', id, 'example-tester', 'example-tester', 'FELLOW', true, now() from sections where slug = 'friday'`);
    await sql.query(`insert into submissions (id, "itemId", "userId", "versionId", body, "updatedAt") select 'a-tester', i.id, 'a-tester', v.id, 'My own answer', now() from homework_items i join homework_versions v on v."itemId" = i.id where i.slug = 'library-hold'`);
    await sql.query(`update section_members set role = 'TA' where "githubLogin" = 'example-maya-okafor'`);
    // Maya belongs in the Friday section only, so the seed has to take her out of this one again.
    await sql.query(`insert into section_members (id, "sectionId", "githubLogin", role, "updatedAt") select 'moved', s.id, 'example-maya-okafor', 'TA', now() from sections s where s.slug = 'tuesday'`);

    const again = await seed({ SEED_STAGING: "1" });
    expectOk(again, true);
    expect(again.said).toContain("2 user(s) signed in here after it was seeded");

    const { rows } = await sql.query(`select m."githubLogin", m.role, m."interviewPrep", (select array_agg(s.body) from submissions s where s."userId" = m."userId") as work from section_members m where m."githubLogin" in ('a-tester', 'example-tester', 'example-maya-okafor') order by 1`);
    expect(rows).toEqual([
      { githubLogin: "a-tester", role: "FELLOW", interviewPrep: false, work: ["My own answer"] },
      // And the made-up people are back to how they began.
      expect.objectContaining({ githubLogin: "example-maya-okafor", role: "FELLOW" }),
      { githubLogin: "example-tester", role: "FELLOW", interviewPrep: true, work: null },
    ]);
  }, 2 * MINUTE);

  it("refuses the same database anywhere but in the staging deploy", async () => {
    const refused = await seed();
    expectOk(refused, false);
    expect(refused.said).toContain("may hold real people");
  }, MINUTE);

  it("refuses a database that somebody real was in first, in the staging deploy too", async () => {
    await signIn("a-real-fellow", "-1 day");
    const refused = await seed({ SEED_STAGING: "1" });
    expectOk(refused, false);
    expect(refused.said).toContain("may hold real people");
  }, MINUTE);
});
