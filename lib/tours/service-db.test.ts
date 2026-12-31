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
import { doneWeeks } from "../team-badges/homework";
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
let teamItem = "";
let sectionId = "";
const login = (name: string) => `${name.toLowerCase()}-${RUN}`;
const place = async (name: string) => fellowPlace(await loadHomeworkViewer(db, { id: ids[name]!, githubLogin: login(name) }, now))!;
const who = async (name: string) => ({ place: await place(name), userId: ids[name]!, itemId });
const save = async (name: string, step: StepId, answer?: string, when = now) => saveStep(db, await who(name), { step, answer }, () => when);
const platform = async (name: string) => {
  const page = await loadTour(db, { ...(await who(name)), looking: false, now }, 1);
  if (page.tour !== "PLATFORM") throw new Error("Another tour");
  return page;
};
const RIGHT: Partial<Record<StepId, string>> = { syllabus: "3", level: "2" };
const all: StepId[] = ["profile", "syllabus", "tests", "hint", "question", "level"];
const progress = async (name: string, when = now) => (await loadWeeks(db, await place(name), ids[name]!, when))[0]!.items[0]!;

beforeAll(async () => {
  const folders = readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url)));
  const parsed = parseProblems(folders.filter(({ folder }) => folder.endsWith("-tour")).map((one) => ({ ...one, folder: one.folder.replace(/^[^/]+/, COHORT) })));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2094-09-01", SPRING: "2095-01-25" }) } });
  ({ id: sectionId } = await db.section.create({ data: { ...inSemester(COHORT), track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: [1, 8, 15, 22].map((day, index) => ({ week: index + 1, startsAt: at(day) })) } } }));
  for (const name of ["Ana", "Bo", "Cy", "Dee"]) {
    ids[name] = (await db.user.create({ data: { name, email: `${login(name)}@ctp-test.example`, githubLogin: login(name), emailVerified: true, role: "FELLOW", sectionMemberships: { create: { sectionId, githubLogin: login(name), role: "FELLOW" } } } })).id;
    await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: COHORT, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
  }
  const saved = await importProblems(db, parsed.problems);
  if (!saved.ok) throw new Error(saved.errors.join());
  const [first, second] = ["platform-tour", "team-tour"].map((slug) => saved.problems.find((one) => one.slug === slug)!.versionId);
  versionId = first!;
  await db.homeworkVersion.update({ where: { id: versionId }, data: { publishedAt: at(1) } });
  // The team's goes out with the class of Week 2.
  await db.homeworkVersion.update({ where: { id: second! }, data: { publishedAt: at(8) } });
  const items = await db.homeworkItem.findMany({ where: { cohortId: COHORT }, select: { id: true, tour: true } });
  itemId = items.find(({ tour }) => tour === "PLATFORM")!.id;
  teamItem = items.find(({ tour }) => tour === "TEAM")!.id;
});
beforeEach(async () => { await db.submission.deleteMany({ where: { itemId } }); await db.excuseRequest.deleteMany({ where: { itemId } }); await db.badge.deleteMany({ where: { userId: { in: Object.values(ids) } } }); });
afterAll(async () => {
  await db.submission.deleteMany({ where: { itemId: { in: [itemId, teamItem] } } });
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
    expect((await platform("Bo")).profile).toEqual({ picture: true, visibility: "PRIVATE" });
    expect((await platform("Ana")).profile.picture).toBe(false);
    expect(await save("Ana", "profile")).toMatchObject({ ok: true });
  });
  it("checks the class and the level, and doesn't say what's right", async () => {
    const page = await platform("Ana");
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
      expect((await platform("Ana")).classOf).toBeNull();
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
    expect((await loadTour(db, { ...(await who("Ana")), userId: ids.Dee!, looking: true, now }, 1)).done).toEqual([]);
  });
});

describe("the team tour", () => {
  const made: string[] = [];
  const later = at(9);
  const team = async (names: string[], data: { noProject?: boolean; plansHere?: boolean } = {}, joinedAt = at(8)) => {
    const { id } = await db.team.create({ data: { name: `Team ${made.length} ${RUN}`, ...inSemester(COHORT), track: "WEB_DEV", sectionId, project: "", ...data, members: { create: names.map((name) => ({ userId: ids[name]!, joinedAt })) } } });
    made.push(id);
    return id;
  };
  const leave = (teamId: string, when: Date) => db.teamMember.updateMany({ where: { teamId, leftAt: null }, data: { leftAt: when } });
  const about = async (name: string, looking = false, when = later) => {
    const page = await loadTour(db, { ...(await who(name)), itemId: teamItem, looking, now: when }, 2);
    if (page.tour !== "TEAM") throw new Error("Another tour");
    return page;
  };
  const did = async (name: string, step: StepId, answer?: string, when = later) => saveStep(db, { ...(await who(name)), itemId: teamItem }, { step, answer }, () => when);
  const inList = async (name: string, when = later) => (await loadWeeks(db, await place(name), ids[name]!, when)).flatMap(({ items }) => items).find(({ slug }) => slug === "team-tour");
  beforeAll(() => db.sectionMember.updateMany({ where: { userId: ids.Dee! }, data: { role: "FELLOW" } }));
  beforeEach(async () => {
    await db.submission.deleteMany({ where: { itemId: teamItem } });
    await db.team.deleteMany({ where: { id: { in: made } } });
  });

  it("isn't there without a team, and can't be saved", async () => {
    expect(await inList("Ana")).toBeUndefined();
    expect(await did("Ana", "people", "1")).toMatchObject({ ok: false, status: 404 });
  });
  it("shows once they're on one, for each its own steps, and turns itself in", async () => {
    await team(["Ana", "Bo"]);
    expect(await inList("Ana")).toMatchObject({ progress: "not-started", optional: false, ownDue: at(15) });
    const page = await about("Ana");
    expect(page).toMatchObject({ steps: ["people", "plan", "standup", "recap"], people: [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }], sprint: { sprint: 1 } });
    expect(await did("Ana", "people", "3")).toMatchObject({ ok: false, status: 422 });
    expect(await did("Ana", "brainstorm", "person")).toMatchObject({ ok: false, status: 409 });
    // Nor a step of the other tour.
    expect(await did("Ana", "hint")).toMatchObject({ ok: false, status: 409 });
    for (const [step, answer] of [["people", "2"], ["plan", "1"], ["standup", "tpm"]] as const) expect(await did("Ana", step, answer)).toMatchObject({ ok: true, page: { turnedIn: null } });
    expect(await did("Ana", "recap", "badges")).toMatchObject({ ok: false, status: 422 });
    expect(await did("Ana", "recap", "abc")).toMatchObject({ ok: true, page: { turnedIn: expect.any(String) } });
    expect((await inList("Ana"))!.progress).toBe("turned-in");
  });
  it("asks nothing about pages that a team doesn't have, and can be done alone", async () => {
    await team(["Ana"], { noProject: true });
    await team(["Bo"], { plansHere: false });
    for (const name of ["Ana", "Bo"]) {
      expect((await about(name)).steps).toEqual(["people", "recap"]);
      await did(name, "people", "1");
      expect(await did(name, "recap", "abc")).toMatchObject({ ok: true, page: { turnedIn: expect.any(String) } });
    }
  });
  it("counts everyone who's on the team's page, also someone who can't sign in for now", async () => {
    await team(["Ana", "Bo"]);
    await db.user.update({ where: { id: ids.Bo! }, data: { status: "SUSPENDED" } });
    try {
      expect(await did("Ana", "people", "1")).toMatchObject({ ok: false, status: 422 });
      expect(await did("Ana", "people", "2")).toMatchObject({ ok: true });
    } finally {
      await db.user.update({ where: { id: ids.Bo! }, data: { status: "ACTIVE" } });
    }
  });
  it("is due a class later for whoever joined just before one", async () => {
    await team(["Ana"], {}, at(13));
    expect((await inList("Ana"))!.ownDue).toEqual(at(22));
    expect((await inList("Ana", at(16)))!.progress).toBe("not-started");
    expect((await inList("Ana", at(23)))!.progress).toBe("past-due");
  });
  it("doesn't come back on another team, and is never late without one", async () => {
    const first = await team(["Ana", "Bo"]);
    for (const [step, answer] of [["people", "2"], ["plan", "1"], ["standup", "tpm"], ["recap", "abc"]] as const) await did("Ana", step, answer);
    await did("Bo", "people", "2");
    await leave(first, at(10));
    await team(["Ana"], {}, at(20));
    expect((await inList("Ana", at(21)))!.progress).toBe("turned-in");
    // Bo is on none now. What was done is kept, and there's nothing to do.
    expect(await inList("Bo", at(23))).toMatchObject({ optional: true, progress: "started" });
    expect(await about("Bo", false, at(23))).toMatchObject({ steps: [], team: null, done: ["people"] });
  });
  it("can be turned in when the last steps went away", async () => {
    const first = await team(["Ana", "Bo"]);
    await did("Ana", "people", "2");
    await did("Ana", "recap", "abc");
    await leave(first, at(10));
    await team(["Ana"], { noProject: true }, at(10));
    expect(await did("Ana", "people", undefined, at(11))).toMatchObject({ ok: true, page: { turnedIn: expect.any(String) } });
  });
  it("shows every step to whoever looks", async () => {
    expect(await about("Ana", true)).toMatchObject({ steps: ["people", "plan", "standup", "brainstorm", "recap"], team: null, done: [] });
  });
  it("keeps nobody's week open when it's due later", async () => {
    await team(["Ana"], {}, at(13));
    const week = async (when: Date) => (await doneWeeks(db, { semesterId: (await place("Ana")).semesterId, track: "WEB_DEV", userIds: [ids.Ana!] }, when)).get(ids.Ana!)!.find((one) => one.week === 2);
    expect(await week(at(14))).toBeUndefined();
    await db.teamMember.updateMany({ where: { userId: ids.Ana! }, data: { joinedAt: at(8) } });
    expect(await week(at(14))).toMatchObject({ done: false });
  });
});

describe("its folder", () => {
  const read = (settings: string) => parseProblem({ folder: "spring-2027/week-01/00-a-tour", files: { "problem.md": `---\ntitle: A tour\nweek: 1\nposition: 0\n${settings}\n---\nGo.` } });
  it("says which tour it is, and nothing else does", () => {
    expect(read("kind: TOUR\ntour: platform")).toMatchObject({ ok: true, problem: { tour: "PLATFORM", hintsOn: false, sheetHeading: "W1 Tour: A tour" } });
    expect(read("kind: TOUR\ntour: team")).toMatchObject({ ok: true, problem: { tour: "TEAM" } });
    for (const wrong of ["kind: TOUR", "kind: TICK\ntour: platform", "kind: TOUR\ntour: moon", "kind: TOUR\ntour: platform\ntrack: data-science"]) expect(read(wrong).ok).toBe(false);
  });
});
