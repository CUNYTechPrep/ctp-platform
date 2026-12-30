// The platform tour, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { readProblemFolders } from "../../scripts/homework/read-folder";
import { createNodeClient } from "../db-node";
import { inSemester, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { fellowPlace, loadHomeworkViewer } from "../homework/access";
import { saveDraft } from "../homework/drafts";
import { loadWeeks } from "../homework/fellow";
import { importProblems } from "../homework/import";
import { parseProblem, parseProblems } from "../homework/problem-files";
import { turnIn } from "../homework/turn-in";
import { loadTour, saveStep } from "./service";
import type { StepId } from "./steps";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `tour-${RUN}`;
const at = (day: number) => new Date(Date.UTC(2095, 1, day, 20));
const now = at(2);
const ids: Record<string, string> = {};
let itemId = "";
let versionId = "";
let sectionId = "";
const login = (name: string) => `${name.toLowerCase()}-${RUN}`;
const place = async (name: string) => fellowPlace(await loadHomeworkViewer(db, { id: ids[name]!, githubLogin: login(name) }, now))!;
const who = async (name: string) => ({ place: await place(name), userId: ids[name]!, itemId });
const save = async (name: string, step: StepId, answer?: string, when = now) => saveStep(db, await who(name), { step, answer }, () => when);
const RIGHT: Partial<Record<StepId, string>> = { syllabus: "3", level: "2" };
const all: StepId[] = ["profile", "syllabus", "tests", "hint", "question", "level"];
const progress = async (name: string, when = now) => (await loadWeeks(db, await place(name), ids[name]!, when))[0]!.items[0]!;

beforeAll(async () => {
  const folders = readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url)));
  const parsed = parseProblems(folders.filter(({ folder }) => folder.endsWith("platform-tour")).map((one) => ({ ...one, folder: one.folder.replace(/^[^/]+/, COHORT) })));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2094-09-01", SPRING: "2095-01-25" }) } });
  ({ id: sectionId } = await db.section.create({ data: { ...inSemester(COHORT), track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: [1, 8, 15, 22].map((day, index) => ({ week: index + 1, startsAt: at(day) })) } } }));
  for (const name of ["Ana", "Bo", "Cy", "Dee"]) {
    ids[name] = (await db.user.create({ data: { name, email: `${login(name)}@ctp-test.example`, githubLogin: login(name), emailVerified: true, role: "FELLOW", sectionMemberships: { create: { sectionId, githubLogin: login(name), role: "FELLOW" } } } })).id;
    await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: COHORT, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
  }
  const saved = await importProblems(db, parsed.problems);
  if (!saved.ok) throw new Error(saved.errors.join());
  versionId = saved.problems[0]!.versionId;
  await db.homeworkVersion.update({ where: { id: versionId }, data: { publishedAt: at(1) } });
  itemId = (await db.homeworkItem.findFirstOrThrow({ where: { cohortId: COHORT } })).id;
});
beforeEach(async () => { await db.submission.deleteMany({ where: { itemId } }); await db.excuseRequest.deleteMany({ where: { itemId } }); await db.badge.deleteMany({ where: { userId: { in: Object.values(ids) } } }); });
afterAll(async () => {
  await db.submission.deleteMany({ where: { itemId } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

describe("the platform tour", () => {
  it("is the first thing in its week, and turns itself in with the last step, in any order", async () => {
    expect(await progress("Ana")).toMatchObject({ slug: "platform-tour", kind: "TOUR", progress: "not-started", optional: false });
    for (const step of [...all].reverse().slice(0, -1)) expect(await save("Ana", step, RIGHT[step])).toMatchObject({ ok: true, page: { turnedIn: null } });
    expect((await progress("Ana")).progress).toBe("started");
    expect(await save("Ana", "profile")).toMatchObject({ ok: true, page: { turnedIn: expect.any(String), done: expect.arrayContaining(all) } });
    expect((await progress("Ana")).progress).toBe("turned-in");
    // Pressing something again changes nothing.
    await save("Ana", "tests", undefined, at(4));
    expect(await db.submission.findFirstOrThrow({ where: { itemId }, select: { submittedAt: true, body: true, claims: true } })).toEqual({ submittedAt: now, body: "", claims: null });
  });
  it("needs no picture, and says whether there is one", async () => {
    await db.profile.create({ data: { userId: ids.Bo!, visibility: "PRIVATE", avatarKey: "avatars/made-up" } });
    expect((await loadTour(db, { ...(await who("Bo")), looking: false }, 1)).profile).toEqual({ picture: true, visibility: "PRIVATE" });
    expect((await loadTour(db, { ...(await who("Ana")), looking: false }, 1)).profile.picture).toBe(false);
    expect(await save("Ana", "profile")).toMatchObject({ ok: true });
  });
  it("checks the class and the level, and doesn't say what's right", async () => {
    const page = await loadTour(db, { ...(await who("Ana")), looking: false }, 1);
    expect(page.classOf).toMatchObject({ week: 3, choices: [{ id: "2" }, { id: "3" }, { id: "4" }] });
    expect(JSON.stringify(page)).not.toContain("right");
    expect(await save("Ana", "syllabus", "2")).toMatchObject({ ok: false, status: 422 });
    expect(await save("Ana", "level", "1")).toMatchObject({ ok: false, status: 422 });
    expect(await save("Ana", "level")).toMatchObject({ ok: false, status: 422 });
    expect(await db.submission.count({ where: { itemId } })).toBe(0);
    // Their own next level, and the last one for someone who has it.
    for (const [level, next] of [[2, "3"], [4, "4"]] as const) {
      await db.badge.deleteMany({ where: { userId: ids.Cy! } });
      await db.badge.create({ data: { userId: ids.Cy!, kind: "LEVEL", level } });
      await db.submission.deleteMany({ where: { itemId } });
      expect(await save("Cy", "level", next)).toMatchObject({ ok: true });
    }
  });
  it("only asks about a class when there are enough dates", async () => {
    await db.classSession.deleteMany({ where: { sectionId, week: 4 } });
    try {
      expect((await loadTour(db, { ...(await who("Ana")), looking: false }, 1)).classOf).toBeNull();
      expect(await save("Ana", "syllabus")).toMatchObject({ ok: true });
    } finally {
      await db.classSession.create({ data: { sectionId, week: 4, startsAt: at(22) } });
    }
  });
  it("can be done late, and takes a request to be excused away", async () => {
    await db.excuseRequest.create({ data: { itemId, userId: ids.Ana!, reason: "I was sick" } });
    for (const step of all) await save("Ana", step, RIGHT[step], at(9));
    expect((await progress("Ana", at(9))).progress).toBe("turned-in-late");
    expect(await db.excuseRequest.count({ where: { itemId } })).toBe(0);
  });
  it("can't be turned in or written in another way", async () => {
    const { place: here, userId } = await who("Ana");
    const about = { place: here, userId, itemId, openedBy: userId, versionId, expectedUpdatedAt: null, now };
    expect(await turnIn(db, { ...about, lateIsFine: true })).toMatchObject({ ok: false, reason: "empty" });
    expect(await saveDraft(db, { place: here, userId, itemId, input: { openedBy: userId, expectedUpdatedAt: null, versionId, body: "Done" }, now })).toMatchObject({ ok: false });
  });
  it("saves two steps that come at once", async () => {
    await Promise.all([save("Ana", "tests"), save("Ana", "hint"), save("Ana", "question")]);
    expect((await db.submission.findFirstOrThrow({ where: { itemId } })).steps.sort()).toEqual(["hint", "question", "tests"]);
  });
  it("is for the fellows of the section", async () => {
    const here = await who("Dee");
    await db.sectionMember.updateMany({ where: { userId: ids.Dee! }, data: { role: "TA" } });
    expect(await saveStep(db, here, { step: "tests" }, () => now)).toMatchObject({ ok: false, status: 404 });
    expect((await loadTour(db, { ...(await who("Ana")), userId: ids.Dee!, looking: true }, 1)).done).toEqual([]);
  });
});

describe("its folder", () => {
  const read = (settings: string) => parseProblem({ folder: "spring-2027/week-01/00-a-tour", files: { "problem.md": `---\ntitle: A tour\nweek: 1\nposition: 0\n${settings}\n---\nGo.` } });
  it("says which tour it is, and nothing else does", () => {
    expect(read("kind: TOUR\ntour: platform")).toMatchObject({ ok: true, problem: { tour: "PLATFORM", hintsOn: false, sheetHeading: "W1 Tour: A tour" } });
    for (const wrong of ["kind: TOUR", "kind: TICK\ntour: platform", "kind: TOUR\ntour: moon", "kind: TOUR\ntour: platform\ntrack: data-science"]) expect(read(wrong).ok).toBe(false);
  });
});
