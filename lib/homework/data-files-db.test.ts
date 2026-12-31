// Who can download a problem's dataset, and that a problem without one stays as it was. Against the local Postgres,
// with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, it } from "vitest";

import { checkSolutions } from "../../scripts/homework/check-solutions";
import { readProblemFolders } from "../../scripts/homework/read-folder";
import { createNodeClient } from "../db-node";
import { teaches, twoSemesters } from "../dev-data/test-cohort";
import { loadHomeworkViewer } from "./access";
import { loadDataFile } from "./data-files";
import { loadProblem } from "./fellow";
import { contentHash, importProblems } from "./import";
import { parseProblem, parseProblems, type ProblemFolder } from "./problem-files";
import { publishVersion } from "./publish";
import { saveSections, sectionsSchema } from "./sections";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `data-${RUN}`;
const NOW = new Date("2027-02-01T12:00:00Z");
const ids: Record<string, string> = {};
let cohortId = "";

const TESTS = JSON.stringify({ function: { python: "rows" }, params: ["path"], tests: ["a", "b", "c"].map((name) => ({ name, input: { path: "data/plants.csv" }, expected: 2 })) });
const plants = (content: string, more: Record<string, string> = {}): ProblemFolder => ({
  folder: `${COHORT}/week-01/01-plants`,
  files: { "problem.md": "---\ntitle: Plants\nweek: 1\nposition: 1\nkind: CODE\nhints: false\ntrack: data-science\n---\nHow many plants?", "starter.py": "def rows(path):\n    pass\n", "tests.json": TESTS, "data/plants.csv": content, "staff/solution.py": "def rows(path):\n    with open(path) as file:\n        return len(file.readlines()) - 1\n", ...more },
});
const read = (folder: ProblemFolder) => {
  const parsed = parseProblems([folder]);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.problems;
};
const item = () => db.homeworkItem.findFirstOrThrow({ where: { cohortId }, include: { versions: { orderBy: { number: "desc" } } } });
const viewer = async (name: string) => loadHomeworkViewer(db, await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }), NOW);
const file = async (name: string, more: { name?: string; versionId?: string; section?: string } = {}) => loadDataFile(db, await viewer(name), { itemId: (await item()).id, name: "plants.csv", now: NOW, ...more });
const download = async (...asked: Parameters<typeof file>) => (await file(...asked))?.content ?? null;

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) } })).id;
  const accounts = { ana: {}, bo: {}, eve: {}, web: {}, ta: teaches("TA", "DATA_SCIENCE"), teacher: teaches("INSTRUCTOR", "DATA_SCIENCE"), webTeacher: teaches("INSTRUCTOR") };
  for (const [name, more] of Object.entries(accounts)) ids[name] = (await db.user.create({ data: { name, role: "FELLOW", email: `${name}-${RUN}@ctp-test.example`.toLowerCase(), emailVerified: true, githubLogin: `${name}-${RUN}`.toLowerCase(), ...more } })).id;
  const people = (list: [string, string][]) => list.map(([name, role]) => ({ github: `${name}-${RUN}`, role }));
  const classes = [{ week: 1, startsAt: "2027-01-28T20:00:00Z" }];
  const sections = [
    { name: "Data", slug: "data", track: "data-science", classes, members: people([["ana", "FELLOW"], ["bo", "FELLOW"], ["ta", "TA"], ["teacher", "INSTRUCTOR"]]) },
    { name: "Evening", slug: "evening", track: "data-science", classes, members: people([["eve", "FELLOW"]]) },
    { name: "Web", slug: "web", classes, members: people([["web", "FELLOW"], ["webTeacher", "INSTRUCTOR"]]) },
  ];
  expect(await saveSections(db, sectionsSchema.parse({ semester: COHORT, sections }))).toMatchObject({ ok: true });
  expect(await importProblems(db, read(plants("name\nFern\nMoss\n")), NOW)).toMatchObject({ ok: true, problems: [{ change: "new" }] });
  expect(await publishVersion(db, (await item()).versions[0]!.id, null)).toBe("published");
});
afterAll(async () => {
  const targets = [...(await db.homeworkItem.findMany({ where: { cohortId }, select: { id: true } })), ...(await db.section.findMany({ where: { cohortId }, select: { id: true } }))].map(({ id }) => id);
  await db.auditLog.deleteMany({ where: { targetId: { in: targets } } });
  await db.homeworkItem.deleteMany({ where: { cohortId } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

it("is for whoever has the problem on their page", async () => {
  for (const name of ["ana", "bo", "ta", "teacher"]) expect(await download(name), name).toBe("name\nFern\nMoss\n");
  // Another track has its own homework.
  for (const name of ["web", "webTeacher"]) expect(await download(name), name).toBeNull();
  expect(await download("ana", { name: "other.csv" })).toBeNull();
  const { versions, week, slug } = await item();
  // A version by its id is an instructor's preview, also when it's the one that's out.
  for (const [name, content] of [["teacher", "name\nFern\nMoss\n"], ["ta", null], ["ana", null], ["webTeacher", null]] as const) expect(await download(name, { versionId: versions[0]!.id }), name).toBe(content);
  const { places } = await viewer("ana");
  const problem = await loadProblem(db, places[0]!, ids.ana!, week, slug, false, NOW);
  expect(problem).toMatchObject({ dataFiles: [{ name: "plants.csv", bytes: 15 }], code: { languages: ["python"], language: "python" } });
  expect(JSON.stringify(problem)).not.toContain("Moss");
});

it("stays with its version, so a draft's data is the instructor's until it's out", async () => {
  expect(await importProblems(db, read(plants("name\nFern\nMoss\n")), NOW)).toMatchObject({ problems: [{ change: "unchanged" }] });
  expect(await importProblems(db, read(plants("name\nFern\nIvy\n")), NOW)).toMatchObject({ problems: [{ change: "changed", version: 2 }] });
  const draft = (await item()).versions[0]!.id;
  expect(await download("ana")).toBe("name\nFern\nMoss\n");
  expect(await download("teacher", { versionId: draft })).toBe("name\nFern\nIvy\n");
  expect(await download("teacher", { versionId: "someone-elses" })).toBeNull();
});

it("is the one of the section that staff have open", async () => {
  const evening = await db.section.findFirstOrThrow({ where: { cohortId, slug: "evening" }, select: { id: true } });
  expect(await publishVersion(db, (await item()).versions[0]!.id, null, { sectionIds: [evening.id] })).toBe("published");
  for (const name of ["ta", "teacher"]) {
    expect(await download(name, { section: "evening" }), name).toBe("name\nFern\nIvy\n");
    for (const section of [undefined, "data"]) expect(await download(name, { section }), name).toBe("name\nFern\nMoss\n");
    expect(await download(name, { section: "web" }), name).toBeNull();
  }
  // A fellow has one section, whatever the address says.
  expect(await download("ana", { section: "evening" })).toBe("name\nFern\nMoss\n");
  expect(await download("eve")).toBe("name\nFern\nIvy\n");
  expect(await download("webTeacher", { section: "evening" })).toBeNull();
});

it("has the notebook too, for the same people, and a changed one is a new version", async () => {
  const notebook = (text: string) => JSON.stringify({ cells: [{ cell_type: "markdown", metadata: {}, source: [text] }], metadata: {}, nbformat: 4, nbformat_minor: 5 });
  const before = (await item()).versions[0]!.number;
  for (const [text, more] of [["Look at the plants.", 1], ["Look again.", 2]] as const) expect(await importProblems(db, read(plants("name\nFern\nIvy\n", { "notebook.ipynb": notebook(text) })), NOW)).toMatchObject({ problems: [{ change: "changed", version: before + more }] });
  const draft = (await item()).versions[0]!.id;
  expect(await download("teacher", { name: "notebook.ipynb", versionId: draft })).toBe(notebook("Look again."));
  // A dataset keeps its name, because the code opens it by that.
  expect([await file("teacher", { name: "notebook.ipynb", versionId: draft }), await file("teacher", { versionId: draft })].map((one) => one?.saveAs)).toEqual([`${(await item()).slug}.ipynb`, "plants.csv"]);
  for (const name of ["ana", "ta", "webTeacher"]) expect(await download(name, { name: "notebook.ipynb", versionId: draft }), name).toBeNull();
  // What's out has none.
  expect(await download("ana", { name: "notebook.ipynb" })).toBeNull();
});

it("isn't for one web dev section when it's only in Python", async () => {
  const folder = plants("name\nFern\nMoss\n");
  folder.files["problem.md"] = folder.files["problem.md"]!.replace("track:", "section: web\ntrack:");
  expect(await importProblems(db, read(folder), NOW)).toEqual({ ok: false, errors: ["plants is only in Python, and web is a web dev section."] });
});

it("doesn't change the hash of a problem without data, so nothing old gets a new version", () => {
  const folder = readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url))).find(({ folder: name }) => name.endsWith("longest-name"))!;
  const parsed = parseProblem(folder);
  if (!parsed.ok) throw new Error(parsed.errors.join("\n"));
  expect(contentHash(parsed.problem)).toBe("33a4e52d493196e7648f563352cdabde9c0f1977659aec868cd57d958bb1e6b1");
});

it("runs the solution next to its own data, and to no other problem's", async () => {
  const check = (folders: ProblemFolder[]) => checkSolutions(folders.map((disk) => ({ disk, problem: read(disk)[0]! })));
  const good = plants("name\nFern\nMoss\n");
  const other: ProblemFolder = { folder: `${COHORT}/week-01/02-more`, files: { ...good.files, "problem.md": good.files["problem.md"]!.replace("position: 1", "position: 2") } };
  delete other.files["data/plants.csv"];
  const errors = await check([good, other]);
  expect(Object.keys(errors)).toEqual([other.folder]);
  // Nor when a solution moved into the folder with the data.
  const solved = (folder: ProblemFolder, first: string): ProblemFolder => ({ ...folder, files: { ...folder.files, "staff/solution.py": `import os\ndef rows(path):\n    ${first}\n    with open(os.path.basename(path)) as file:\n        return len(file.readlines()) - 1\n` } });
  expect(Object.keys(await check([solved(good, "if os.path.isdir('data'): os.chdir('data')"), solved(other, "pass")]))).toEqual([other.folder]);
  // A package that Pyodide doesn't have is found without the internet.
  const odd = { ...good, files: { ...good.files, "problem.md": good.files["problem.md"]!.replace("hints: false", "hints: false\npackages:\n  - not-a-package") } };
  expect(await check([odd])).toEqual({ [good.folder]: ["Pyodide has no package called not-a-package, so it can't run in a browser."] });
}, 60_000);
