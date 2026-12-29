// Who reads which class docs, drafts, and two people who save at once, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { loadHomeworkViewer } from "../homework/access";
import type { Who } from "../permissions";
import { docsPlaces, inPlace, pickPlace, type DocsPlace } from "./access";
import type { Part, SaveInput, Words } from "./parts";
import { loadClassHomework, loadForEditor, loadHomework, loadPage, loadSyllabus, saveText } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `docs-${RUN}`;
const SPRING = inSemester(COHORT).semesterId;
const FALL = inSemester(COHORT, "FALL").semesterId;
const day = (week: number, hours = 0) => new Date(Date.UTC(2095, 1, 4 + (week - 1) * 7, 20 + hours));
const now = day(3, 1);
const autumn = new Date("2094-10-15T20:00:00Z");
const ids: Record<string, string> = {};
const sections: Record<string, string> = {};
const login = (name: string) => `${name.toLowerCase()}-${RUN}`;
const viewer = (name: string, at = now) => loadHomeworkViewer(db, { id: ids[name]!, githubLogin: login(name) }, at);
const NOBODY: Who = { roles: [], staffRoles: [], extraPermissions: [] };
const WEB_STAFF: Who = { roles: ["STAFF"], staffRoles: ["WEB_DEV"], extraPermissions: [] };
const placesOf = async (name: string, { who = NOBODY, at = now } = {}): Promise<DocsPlace[]> => docsPlaces(db, await viewer(name, at), who, at);
/** Only this test's own semesters: staff see every section of their track in the database. */
const here = (places: DocsPlace[]) => places.filter(({ semesterId }) => [SPRING, FALL].includes(semesterId)).map(({ semesterId, sectionSlug, as }) => `${semesterId === FALL ? "fall " : ""}${sectionSlug} ${as}`);

const WEEK: Part = { kind: "WEEK", week: 3 };
const words = (more: Partial<Words> = {}): Words => ({ title: "Queues", body: "Who waits for whom.", speaker: "Sam Sample", published: true, sections: [], ...more });
const save = async (name: string, { expected = 0, part = WEEK, semesterId = SPRING, track = "WEB_DEV", ...more }: Partial<SaveInput> & { words?: Words } = {}) => saveText(db, await viewer(name), { semesterId, track, part, expected, words: words(), ...more });
const open = async (name: string, options: Partial<Parameters<typeof loadSyllabus>[3]> = {}) => {
  const [place] = await placesOf(name);
  return loadSyllabus(db, place!, now, { drafts: place!.mayEdit, ...options });
};

beforeAll(async () => {
  await db.cohort.create({ data: { name: COHORT, startsOn: new Date("2094-09-01"), endsOn: new Date("2095-05-14"), ...twoSemesters(COHORT, { FALL: "2094-09-01", SPRING: "2095-01-25" }) } });
  for (const [key, slug, track, term] of [["friday", "friday", "WEB_DEV", "SPRING"], ["tuesday", "tuesday", "WEB_DEV", "SPRING"], ["data", "data", "DATA_SCIENCE", "SPRING"], ["fall", "friday", "WEB_DEV", "FALL"]] as const) {
    const start = term === "FALL" ? -120 : 0;
    const dates = Array.from({ length: 5 }, (_, at) => ({ week: at + 1, startsAt: new Date(day(at + 1).getTime() + start * 24 * 60 * 60 * 1000), inPerson: slug === "tuesday" }));
    sections[key] = (await db.section.create({ data: { ...inSemester(COHORT, term), track, name: key, slug, classSessions: { create: dates } }, select: { id: true } })).id;
  }
  const make = async (name: string, places: string[], role: "FELLOW" | "TA" | "INSTRUCTOR" | "STAFF" = "FELLOW", track: "WEB_DEV" | "DATA_SCIENCE" = "WEB_DEV") => {
    ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${login(name)}@ctp-test.example`, githubLogin: login(name), emailVerified: true, ...(role === "FELLOW" || role === "STAFF" ? { role } : { ...teaches(role, track), role: "MENTOR" as const }) } })).id;
    if (role === "FELLOW") await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: COHORT, role, ...withTracks(COHORT, { SPRING: track }) } });
    if (role !== "STAFF") for (const section of places) await db.sectionMember.create({ data: { sectionId: sections[section]!, githubLogin: login(name), role, userId: ids[name]! } });
  };
  await make("Ana", ["friday"]);
  await make("Dee", ["data"], "FELLOW", "DATA_SCIENCE");
  await make("Alone", []);
  await make("Dropped", ["friday"]);
  await db.cohortMembership.updateMany({ where: { userId: ids.Dropped!, cohortId: COHORT }, data: { droppedAt: day(2) } });
  await make("Ta", ["tuesday"], "TA");
  await make("Teacher", ["friday", "fall"], "INSTRUCTOR");
  await make("Second", ["tuesday"], "INSTRUCTOR");
  await make("Data", ["data"], "INSTRUCTOR", "DATA_SCIENCE");
  await make("Staff", [], "STAFF");
  // A fellow in one track who's a TA in the other.
  await make("Both", ["friday"]);
  await db.user.update({ where: { id: ids.Both! }, data: { extraRoles: ["TA"], teachingTracks: { create: { ta: ["DATA_SCIENCE"] } } } });
  await db.sectionMember.create({ data: { sectionId: sections.data!, githubLogin: login("Both"), role: "TA", userId: ids.Both! } });
  await db.homeworkItem.create({ data: { ...inSemester(COHORT), week: 3, position: 1, slug: "first", kind: "WRITING", sheetHeading: "First", versions: { create: { number: 1, title: "For everyone", prompt: "x", contentHash: "x", createdAt: day(1) } } } });
  const first = await db.homeworkItem.findFirstOrThrow({ where: { semesterId: SPRING, slug: "first" }, select: { id: true } });
  await db.homeworkItem.create({ data: { ...inSemester(COHORT), week: 3, position: 2, slug: "second", kind: "WRITING", sheetHeading: "Second", opensAfterId: first.id, versions: { create: { number: 1, title: "Part 2", prompt: "x", contentHash: "x", createdAt: day(1) } } } });
  await db.homeworkItem.create({ data: { ...inSemester(COHORT), week: 3, position: 3, slug: "prep", kind: "WRITING", sheetHeading: "Prep", interviewPrep: true, versions: { create: { number: 1, title: "Only for prep", prompt: "x", contentHash: "x", createdAt: day(1) } } } });
}, 60_000);
beforeEach(async () => {
  await db.classText.deleteMany({ where: { semesterId: { in: [SPRING, FALL] } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.homeworkItem.deleteMany({ where: { cohortId: COHORT, opensAfterId: { not: null } } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

it("gives everyone only the sections that are theirs to read", async () => {
  expect(here(await placesOf("Ana"))).toEqual(["friday FELLOW"]);
  expect(here(await placesOf("Ta"))).toEqual(["tuesday TA", "friday TA"]);
  expect(here(await placesOf("Teacher"))).toEqual(["friday INSTRUCTOR", "tuesday INSTRUCTOR"]);
  for (const name of ["Alone", "Dropped", "Staff"]) expect(await placesOf(name), name).toEqual([]);
  // Both of someone's tracks, their own section first.
  expect(here(await placesOf("Both"))).toEqual(["friday FELLOW", "data TA"]);
  const [own, other] = await placesOf("Both");
  expect([own!.mayShow, own!.hasHomework, other!.mayShow, other!.hasHomework]).toEqual([false, true, true, false]);
});

it("lets the staff of a track read what's published, without the homework, the drafts or the page for class", async () => {
  const places = (await placesOf("Staff", { who: WEB_STAFF })).filter(({ semesterId }) => semesterId === SPRING);
  expect(here(places)).toEqual(["friday TRACK_STAFF", "tuesday TRACK_STAFF"]);
  expect(places.every(({ mayEdit, mayShow, hasHomework }) => !mayEdit && !mayShow && !hasHomework)).toBe(true);
  expect(await loadHomework(db, places[0]!, ids.Staff!, now)).toBeNull();
  // An Admin has no track of their own by that role.
  expect(await placesOf("Staff", { who: { ...WEB_STAFF, staffRoles: ["ADMIN"] } })).toEqual([]);
});

it("lets an instructor write a semester that comes, and nobody else look into it", async () => {
  expect(here(await placesOf("Teacher", { at: autumn }))).toEqual(["fall friday INSTRUCTOR", "friday INSTRUCTOR", "tuesday INSTRUCTOR"]);
  // Once spring runs, fall is over and leaves the list.
  const places = await placesOf("Teacher");
  expect(pickPlace(places, { semester: `${COHORT}-fall` })).toBeNull();
  expect(pickPlace(places, { section: "tuesday" })).toMatchObject({ sectionSlug: "tuesday" });
  expect(pickPlace(places, { section: "nobody" })).toBeNull();
  expect(inPlace(places, places[1]!, 4)).toBe("?section=tuesday&week=4");
  expect(inPlace(await placesOf("Ana"), places[0]!)).toBe("");
});

it("keeps a draft for the instructors of the track, and doesn't say that there is one", async () => {
  expect(await save("Teacher", { words: words({ published: false }) })).toMatchObject({ ok: true });
  expect(await open("Teacher")).toMatchObject({ drafts: [3], open: { week: 3, text: { title: "Queues", draft: true } } });
  for (const name of ["Ana", "Ta"]) expect(await open(name), name).toMatchObject({ drafts: [], open: { week: 3, text: null } });
  // The page for class asks without drafts, for an instructor too.
  expect(await open("Teacher", { drafts: false })).toMatchObject({ drafts: [], open: { text: null } });
  // A draft of a week without a class doesn't make a stop for anyone else.
  await save("Teacher", { part: { kind: "WEEK", week: 9 }, words: words({ published: false }) });
  expect((await open("Ana")).line.stops.map(({ week }) => week)).toEqual([1, 2, 3, 4, 5]);
  expect((await open("Teacher")).line.stops.at(-1)!.week).toBe(9);
  await save("Teacher", { part: { kind: "LADDER", week: 0 }, words: words({ published: false }) });
  expect(await loadPage(db, { semesterId: SPRING, track: "WEB_DEV" }, "LADDER", false)).toBeNull();
  expect(await loadPage(db, { semesterId: SPRING, track: "WEB_DEV" }, "LADDER", true)).toMatchObject({ draft: true });
});

it("shows each section its own speaker and note", async () => {
  await save("Teacher", { words: words({ sections: [{ id: sections.tuesday!, speaker: "Robin Example", note: "Room 5" }, { id: sections.data!, speaker: "", note: "Not of this track" }] }) });
  expect((await open("Ana")).open).toMatchObject({ inPerson: false, sprint: "Sprint 1, week 1 of 2", text: { speaker: "Sam Sample", note: "", draft: false } });
  expect((await open("Ta")).open).toMatchObject({ inPerson: true, text: { speaker: "Robin Example", note: "Room 5" } });
  expect(await db.classTextSection.count({ where: { sectionId: sections.data! } })).toBe(0);
});

it("is only saved by an instructor of that track and semester", async () => {
  for (const name of ["Ana", "Ta", "Data", "Alone", "Staff", "Both"]) {
    expect(await save(name), name).toEqual({ ok: false, status: 404 });
    expect(await loadForEditor(db, await viewer(name), { semesterId: SPRING, track: "WEB_DEV" }, WEEK), name).toBeNull();
  }
  // Second doesn't teach in the fall.
  expect(await save("Second", { semesterId: FALL })).toEqual({ ok: false, status: 404 });
  expect(await db.classText.count({ where: { semesterId: { in: [SPRING, FALL] } } })).toBe(0);
  expect((await loadForEditor(db, await viewer("Second"), { semesterId: SPRING, track: "WEB_DEV" }, WEEK))!.sections.map(({ name }) => name)).toEqual(["friday", "tuesday"]);
});

it("doesn't save over words that somebody else saved in the meantime", async () => {
  await save("Teacher");
  expect(await save("Second", { words: words({ title: "Stacks" }) })).toMatchObject({ ok: false, status: 409, saved: { version: 1, savedBy: `Teacher ${RUN}`, words: { title: "Queues" } } });
  // The same words again, because an answer got lost.
  expect(await save("Teacher")).toMatchObject({ ok: true, saved: { version: 1 } });
  expect(await save("Second", { expected: 1, words: words({ title: "Stacks" }) })).toMatchObject({ ok: true, saved: { version: 2, savedBy: `Second ${RUN}` } });
  // Two first saves at the same moment: one of them waits, and then gets the other's.
  const part: Part = { kind: "WEEK", week: 4 };
  const both = await Promise.all([save("Teacher", { part, words: words({ title: "A" }) }), save("Second", { part, words: words({ title: "B" }) })]);
  expect(both.map(({ ok }) => ok).sort()).toEqual([false, true]);
});

it("writes down who saved what, and never the words", async () => {
  await save("Teacher", { words: words({ published: false }) });
  await save("Teacher", { expected: 1 });
  await save("Teacher", { expected: 2, words: words({ published: false, title: "Secret plans" }) });
  const rows = await db.auditLog.findMany({ where: { actorId: ids.Teacher! }, orderBy: { createdAt: "asc" }, select: { action: true, metadata: true, scopes: true } });
  expect(rows.map(({ action }) => action)).toEqual(["class_docs.saved", "class_docs.published", "class_docs.hidden"]);
  expect(rows[1]).toMatchObject({ metadata: { track: "WEB_DEV", kind: "WEEK", week: 3, term: "SPRING", version: 2 }, scopes: ["track:WEB_DEV"] });
  expect(JSON.stringify(rows)).not.toMatch(/Queues|waits|Sample|Secret/);
});

it("puts homework with a week, and only what everyone has on the page for class", async () => {
  const [ana] = await placesOf("Ana");
  expect((await loadHomework(db, ana!, ids.Ana!, now))!.find(({ week }) => week === 3)).toMatchObject({ due: day(4), items: [{ title: "For everyone", progress: "not-started" }], waiting: [{ slug: "first" }] });
  const [teacher] = await placesOf("Teacher");
  expect(await loadClassHomework(db, teacher!, 3, now)).toEqual({ due: day(4), items: [{ slug: "first", title: "For everyone", kind: "WRITING", quiz: false }] });
  expect(await loadClassHomework(db, teacher!, 4, now)).toEqual({ due: day(5), items: [] });
});
