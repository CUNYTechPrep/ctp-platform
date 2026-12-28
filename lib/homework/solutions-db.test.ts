// Who can see how a problem is solved, and that it never gets into what fellows or the router get. Against the
// local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { readProblemFolders } from "../../scripts/homework/read-folder";
import type { AskRouter } from "../ai/classroom-router";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { inSemester, teaches, twoSemesters } from "../dev-data/test-cohort";
import { fellowPlace, loadHomeworkViewer } from "./access";
import { loadInterview, talk } from "./interviewer";
import { loadHomeworkFeed } from "./feed";
import { loadProblem, loadWeeks } from "./fellow";
import { nextHint } from "./hints";
import { contentHash, importProblems } from "./import";
import { parseProblems, type ParsedProblem } from "./problem-files";
import { publishVersion } from "./publish";
import { loadReviewedWork } from "./review";
import { saveSections, sectionsSchema } from "./sections";
import { loadSolution } from "./solutions";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const root = fileURLToPath(new URL("../../", import.meta.url));
const RUN = randomUUID().slice(0, 8);
const COHORT = `solved-${RUN}`;
const NOW = new Date("2027-02-01T12:00:00Z");
const MARK = "SOLUTION-MARK";

let cohortId = "";
let problem: ParsedProblem;
const ids: Record<string, string> = {};
const viewer = async (name: string) => loadHomeworkViewer(db, await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }), NOW);
const newest = () => db.homeworkVersion.findFirstOrThrow({ where: { item: { cohortId } }, orderBy: { number: "desc" } });
const seenBy = async (name: string) => loadSolution(db, await viewer(name), (await newest()).id);

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) } })).id;
  const accounts = { ana: {}, ta: teaches("TA"), teacher: teaches("INSTRUCTOR"), dsTa: teaches("TA", "DATA_SCIENCE"), both: teaches("TA"), member: teaches("TA"), staff: { extraRoles: ["STAFF" as const] } };
  for (const [name, more] of Object.entries(accounts)) ids[name] = (await db.user.create({ data: { name, role: "FELLOW", email: `${name}-${RUN}@ctp-test.example`.toLowerCase(), emailVerified: true, githubLogin: `${name}-${RUN}`.toLowerCase(), ...more } })).id;
  const people = (list: [string, string][]) => list.map(([name, role]) => ({ github: `${name}-${RUN}`, role }));
  const sections = [
    { name: "Friday", slug: "friday", classes: [{ week: 1, startsAt: "2027-01-29T20:00:00Z" }], members: people([["ana", "FELLOW"], ["ta", "TA"], ["both", "TA"], ["member", "TA"], ["teacher", "INSTRUCTOR"]]) },
    { name: "Data", slug: "data", track: "data-science", classes: [{ week: 1, startsAt: "2027-01-28T20:00:00Z" }], members: people([["dsTa", "TA"], ["both", "FELLOW"]]) },
  ];
  expect(await saveSections(db, sectionsSchema.parse({ semester: COHORT, sections }))).toMatchObject({ ok: true });
  // A TA who's also a fellow of the cohort, and in no section as one.
  await db.cohortMembership.create({ data: { userId: ids.member!, cohortId, role: "FELLOW" } });
  const folder = readProblemFolders(join(root, "examples/homework")).find(({ folder: name }) => name.endsWith("longest-name"))!;
  const parsed = parseProblems([{ folder: folder.folder.replace("spring-2027", COHORT), files: { ...folder.files, "staff/solution.ts": `// ${MARK} ts`, "staff/solution.py": `# ${MARK} py`, "staff/solution.md": `${MARK} notes` } }]);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  problem = parsed.problems[0]!;
  expect(await importProblems(db, [problem], NOW)).toMatchObject({ ok: true, problems: [{ change: "new" }] });
  expect(await publishVersion(db, (await newest()).id, null)).toBe("published");
});
afterAll(async () => {
  const targets = [...(await db.homeworkItem.findMany({ where: { cohortId }, select: { id: true } })), ...(await db.section.findMany({ where: { cohortId }, select: { id: true } }))].map(({ id }) => id);
  await db.auditLog.deleteMany({ where: { targetId: { in: targets } } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.homeworkItem.deleteMany({ where: { cohortId } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

describe("who sees a solution", () => {
  it("is a TA and an instructor of its track", async () => {
    for (const name of ["ta", "teacher"]) expect(await seenBy(name)).toEqual({ solution: { typescript: `// ${MARK} ts`, python: `# ${MARK} py`, notes: `${MARK} notes` } });
  });
  it("isn't a fellow, the other track, someone who's also a fellow that semester, or staff who don't teach", async () => {
    for (const name of ["ana", "dsTa", "both", "member", "staff"]) expect(await seenBy(name), name).toBeNull();
    expect(await loadSolution(db, await viewer("teacher"), "another")).toBeNull();
  });
  it("ends when they were a fellow in the other semester only for that semester", async () => {
    const fall = await db.section.create({ data: { ...inSemester(COHORT, "FALL"), cohortId, name: "Fall", slug: "fall", members: { create: { userId: ids.ta!, githubLogin: `ta-${RUN}`, role: "FELLOW" } } } });
    expect(await seenBy("ta")).not.toBeNull();
    await db.section.delete({ where: { id: fall.id } });
  });
});

describe("where it never goes", () => {
  it("is anything a fellow gets", async () => {
    const mine = await viewer("ana");
    const place = fellowPlace(mine)!;
    const loaded = (await loadProblem(db, place, ids.ana!, 1, problem.slug, false, NOW))!;
    const who = { place, userId: ids.ana!, itemId: loaded.itemId, now: NOW };
    const work = await db.submission.create({ data: { itemId: loaded.itemId, versionId: loaded.versionId, userId: ids.ana!, status: "SUBMITTED", submittedAt: NOW } });
    const all = [loaded, await loadWeeks(db, place, ids.ana!, NOW), await loadInterview(db, who, true), await nextHint(db, { ...who, ask: false }), await loadHomeworkFeed(db, mine, ids.ana!, NOW), await loadReviewedWork(db, mine, work.id, NOW), await loadReviewedWork(db, await viewer("ta"), work.id, NOW)];
    expect(JSON.stringify(all)).not.toContain(MARK);
  });

  it("is a question to the router", async () => {
    const router: AskRouter = vi.fn(async () => ({ ok: false as const, reason: "unavailable" as const, tokensIn: 0, tokensOut: 0 }));
    const item = await db.homeworkItem.findFirstOrThrow({ where: { cohortId } });
    for (const name of ["ana", "ta"]) {
      const place = (await viewer(name)).places[0]!;
      const who = { place, userId: ids[name]!, itemId: item.id, now: NOW, looking: name === "ta" };
      await talk(db, who, { action: "message", text: "What do I do when two names tie?" }, router, []);
      await talk(db, who, { action: "stuck" }, router, []);
    }
    expect(router).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(router).mock.calls)).not.toContain(MARK);
  });

  it("is any code besides the reader, the import and the pages for TAs and instructors", () => {
    const files = ["app", "lib", "components"].flatMap((dir) => readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }).map((file) => join(dir, file))).filter((file) => /\.tsx?$/.test(file) && !/\.(test|stories)\.tsx?$/.test(file));
    const using = (pattern: RegExp) => files.filter((file) => pattern.test(readFileSync(join(root, file), "utf8"))).sort();
    expect(using(/\bhomeworkSolution\b|\bsolution:\s*(true|\{\s*select)/)).toEqual(["lib/homework/solutions.ts"]);
    expect(using(/homework\/solutions"|"\.\/solutions"/)).toEqual(["app/admin/homework/[id]/page.tsx", "app/homework/review/[id]/page.tsx", "app/homework/week/[week]/[slug]/page.tsx", "lib/homework/import.ts", "lib/homework/question-keys.ts"]);
  });
});

describe("importing a solution", () => {
  it("makes no new version when only the solution changed", async () => {
    const before = await newest();
    expect(contentHash({ ...problem, solution: null })).toBe(contentHash(problem));
    expect(await importProblems(db, [problem], NOW)).toMatchObject({ problems: [{ change: "unchanged", version: 1 }] });
    expect(await importProblems(db, [{ ...problem, solution: { typescript: "// better", python: null, notes: null } }], NOW)).toMatchObject({ problems: [{ change: "solution", version: 1 }] });
    expect((await newest()).id).toBe(before.id);
    expect(await seenBy("ta")).toEqual({ solution: { typescript: "// better", python: null, notes: null } });
    expect(await importProblems(db, [{ ...problem, solution: null }], NOW)).toMatchObject({ problems: [{ change: "solution" }] });
    expect(await seenBy("ta")).toEqual({ solution: null });
    // The log says that it changed, and nothing of what it says.
    const log = await db.auditLog.findMany({ where: { targetId: before.itemId }, select: { action: true, metadata: true } });
    expect(log.filter(({ action }) => action === "homework.solution_imported")).toHaveLength(2);
    expect(JSON.stringify(log)).not.toMatch(/better|SOLUTION/);
  });
  it("keeps the solution of an older version with that version", async () => {
    await importProblems(db, [problem], NOW);
    const first = await newest();
    await importProblems(db, [{ ...problem, prompt: `${problem.prompt} Again.`, solution: { typescript: null, python: null, notes: "The second one" } }], NOW);
    expect((await seenBy("ta"))?.solution?.notes).toBe("The second one");
    expect((await loadSolution(db, await viewer("ta"), first.id))?.solution?.notes).toBe(`${MARK} notes`);
  });
});
