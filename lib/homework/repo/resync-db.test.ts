// What a resync changes, and for whom. Against the local Postgres, with a made-up repo and fixtures of its own that
// go away in afterAll.

import "dotenv/config";
import { randomUUID, generateKeyPairSync } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

import { PrismaClient } from "../../../generated/prisma-node/client";
import type { Db } from "../../auth/store";
import { createAdapter } from "../../db";
import { teaches, twoSemesters } from "../../dev-data/test-cohort";
import { loadHomeworkViewer } from "../access";
import { loadProblem } from "../fellow";
import { saveSections, sectionsSchema } from "../sections";
import { resync } from "./resync";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const COHORT = `resync-${RUN}`;
/** Week 1's class was on January 29, and week 2's is on February 5. */
const NOW = new Date("2027-02-01T12:00:00Z");
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const settings = { appId: "7", privateKey, base: "https://api.github.com" };
const ids: Record<string, string> = {};
let semester = { id: "", slug: "" };
const tmp = mkdtempSync(join(tmpdir(), "resync-"));

const writing = (week: number, title: string, text: string, more = "") => `---\ntitle: ${title}\nweek: ${week}\nposition: 1\nkind: WRITING\nhints: false\n${more}---\n${text}`;
let files: Record<string, string> = {};
let commits = 0;
/** The repo as it is in `files`, at a new commit each time. */
const fetcher = (async (input: string) => {
  const { pathname } = new URL(input);
  const sha = String((commits += 1)).padStart(40, "a");
  if (pathname === "/app/installations") return Response.json([{ id: 1, account: { login: "CUNYTechPrep" } }]);
  if (pathname.endsWith("/access_tokens")) return Response.json({ token: "t" });
  if (pathname === "/installation/repositories") return Response.json({ repositories: [{ full_name: "CUNYTechPrep/made-up", default_branch: "main" }] });
  if (pathname.endsWith("/homework.json")) return new Response(JSON.stringify({ semester: semester.slug }));
  if (pathname.endsWith("/commits/main")) return Response.json({ sha });
  if (pathname.endsWith("/check-runs")) return Response.json({ check_runs: [{ name: "Check homework", status: "completed", conclusion: "success", app: { slug: "github-actions" } }] });
  const root = mkdtempSync(join(tmp, "repo-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, "top", path)), { recursive: true });
    writeFileSync(join(root, "top", path), text);
  }
  return new Response(new Uint8Array(execFileSync("tar", ["-czf", "-", "-C", root, "top"])));
}) as unknown as typeof fetch;

const viewer = async (name: string) => loadHomeworkViewer(db, await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }), NOW);
const press = async (name = "teacher", semesterId = semester.id) => resync(db, await viewer(name), semesterId, settings, { now: NOW, fetcher });
const count = () => db.homeworkVersion.count({ where: { item: { semesterId: semester.id } } });
const seen = async (week: number, slug: string) => (await loadProblem(db, (await viewer("ana")).places[0]!, ids.ana!, week, slug, false, NOW))?.prompt ?? null;

beforeAll(async () => {
  const cohort = await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) }, include: { semesters: true } });
  semester = cohort.semesters.find(({ slug }) => slug === COHORT)!;
  const accounts = { ana: {}, ta: teaches("TA"), teacher: teaches("INSTRUCTOR"), dsTeacher: teaches("INSTRUCTOR", "DATA_SCIENCE"), staff: { role: "STAFF" as const } };
  for (const [name, more] of Object.entries(accounts)) ids[name] = (await db.user.create({ data: { name, role: "FELLOW", email: `${name}-${RUN}@ctp-test.example`.toLowerCase(), emailVerified: true, githubLogin: `${name}-${RUN}`.toLowerCase(), ...more } })).id;
  const people = (list: [string, string][]) => list.map(([name, role]) => ({ github: `${name}-${RUN}`, role }));
  const classes = [{ week: 1, startsAt: "2027-01-29T20:00:00Z" }, { week: 2, startsAt: "2027-02-05T20:00:00Z" }];
  const sections = [
    { name: "Friday", slug: "friday", classes, members: people([["ana", "FELLOW"], ["ta", "TA"], ["teacher", "INSTRUCTOR"]]) },
    { name: "Data", slug: "data", track: "data-science", classes, members: people([["dsTeacher", "INSTRUCTOR"]]) },
  ];
  expect(await saveSections(db, sectionsSchema.parse({ semester: COHORT, sections }))).toMatchObject({ ok: true });
  files = {
    "homework.json": "{}",
    "week-02/01-ahead/problem.md": writing(2, "Ahead", "First text."),
    "week-02/02-data/problem.md": writing(2, "Data", "About plants.", "track: data-science\n").replace("position: 1", "position: 2"),
    "week-02/03-half/notes.md": "Not a problem yet.",
  };
});
afterAll(async () => {
  rmSync(tmp, { recursive: true });
  const items = (await db.homeworkItem.findMany({ where: { semesterId: semester.id }, select: { id: true } })).map(({ id }) => id);
  const sections = (await db.section.findMany({ where: { semesterId: semester.id }, select: { id: true, cohortId: true } })).map((one) => one);
  await db.auditLog.deleteMany({ where: { targetId: { in: [...items, ...sections.map(({ id }) => id)] } } });
  await db.homeworkItem.deleteMany({ where: { id: { in: items } } });
  await db.cohort.deleteMany({ where: { id: sections[0]?.cohortId } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

it("is only for an instructor of that semester", async () => {
  for (const name of ["ana", "ta", "staff"]) expect(await press(name), name).toMatchObject({ ok: false, status: 404 });
  expect(await press("teacher", "another")).toMatchObject({ ok: false, status: 404 });
  expect(await count()).toBe(0);
});

it("brings in drafts of the instructor's own track, and says what was the same the next time", async () => {
  expect(await press()).toMatchObject({ ok: true, same: 0, problems: [{ title: "Ahead", week: 2, change: "new", waits: false }] });
  expect(await count()).toBe(1);
  // Its class hasn't started.
  expect(await seen(2, "ahead")).toBeNull();
  expect(await press()).toMatchObject({ ok: true, same: 1, problems: [] });
  expect(await press("dsTeacher")).toMatchObject({ ok: true, problems: [{ title: "Data", change: "new" }] });

  const item = await db.homeworkItem.findFirstOrThrow({ where: { semesterId: semester.id, slug: "ahead" } });
  const log = await db.auditLog.findMany({ where: { targetId: item.id }, select: { action: true, actorId: true, metadata: true } });
  expect(log).toEqual([{ action: "homework.imported", actorId: ids.teacher, metadata: { version: 1, commit: expect.stringMatching(/^[0-9a-f]{7}$/) } }]);
});

it("leaves homework that's out as it is until someone publishes the change", async () => {
  // Held, so that only publishing counts: these rows get the real time, which is before that class.
  const section = await db.section.findFirstOrThrow({ where: { semesterId: semester.id, slug: "friday" } });
  await db.homeworkDate.create({ data: { sectionId: section.id, week: 1, held: true } });
  files["week-01/01-out/problem.md"] = writing(1, "Out", "First text.");
  expect(await press()).toMatchObject({ ok: true, problems: [{ title: "Out", change: "new" }] });
  const { id } = await db.homeworkVersion.findFirstOrThrow({ where: { item: { semesterId: semester.id, slug: "out" } } });
  await db.homeworkVersion.update({ where: { id }, data: { publishedAt: NOW } });
  files["week-01/01-out/problem.md"] = writing(1, "Out", "Second text.");
  expect(await press()).toMatchObject({ ok: true, same: 1, problems: [{ title: "Out", change: "changed", waits: true }] });
  expect(await seen(1, "out")).toBe("First text.");
});

it("changes nothing when one problem is wrong, and doesn't repeat what's in it", async () => {
  const before = await count();
  files["week-02/01-ahead/problem.md"] = writing(2, "Ahead", "Third text.");
  files["week-02/04-wrong/problem.md"] = writing(3, "SECRET", "x");
  const result = await press();
  expect(result).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(`${semester.slug}/week-02/04-wrong`) });
  expect(JSON.stringify(result)).not.toContain("SECRET");
  expect(await count()).toBe(before);
});
