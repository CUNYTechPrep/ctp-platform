// Who reads which class docs, and drafts, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { hasHomework, loadHomeworkViewer } from "../homework/access";
import type { Who } from "../permissions";
import { docsPlaces, docsTracks, inPlace, linksToDocs, pickPlace, type DocsPlace } from "./access";
import { loadOwnClasses } from "./own-classes";
import { loadClassHomework, loadHomework, loadSyllabus, pageOf } from "./service";
import { readSyllabus } from "./syllabus-file";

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

const file = readSyllabus(`
## Week 2: Stacks
- Speaker: Sam Sample
- Speaker (Tuesday): Robin Example
- Note (Tuesday): Room 5

Who comes first.

## Week 3: Queues
- Draft: not ready

## Week 9: Far away
- Draft

## Fellow ladder
- Draft

Later.
`);
const open = async (name: string, options: Partial<Parameters<typeof loadSyllabus>[4]> = {}) => {
  const [place] = await placesOf(name);
  return loadSyllabus(db, file, place!, now, { drafts: place!.seesDrafts, ...options });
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
  // A data science fellow who taught web dev in the fall.
  await make("Was", ["data"], "FELLOW", "DATA_SCIENCE");
  await db.user.update({ where: { id: ids.Was! }, data: { extraRoles: ["INSTRUCTOR"], teachingTracks: { create: { instructor: ["WEB_DEV"] } } } });
  await db.sectionMember.create({ data: { sectionId: sections.fall!, githubLogin: login("Was"), role: "INSTRUCTOR", userId: ids.Was! } });
  await db.homeworkItem.create({ data: { ...inSemester(COHORT), week: 3, position: 1, slug: "first", kind: "WRITING", sheetHeading: "First", versions: { create: { number: 1, title: "For everyone", prompt: "x", contentHash: "x", createdAt: day(1) } } } });
  const first = await db.homeworkItem.findFirstOrThrow({ where: { semesterId: SPRING, slug: "first" }, select: { id: true } });
  await db.homeworkItem.create({ data: { ...inSemester(COHORT), week: 3, position: 2, slug: "second", kind: "WRITING", sheetHeading: "Second", opensAfterId: first.id, versions: { create: { number: 1, title: "Part 2", prompt: "x", contentHash: "x", createdAt: day(1) } } } });
  await db.homeworkItem.create({ data: { ...inSemester(COHORT), week: 3, position: 3, slug: "prep", kind: "WRITING", sheetHeading: "Prep", interviewPrep: true, versions: { create: { number: 1, title: "Only for prep", prompt: "x", contentHash: "x", createdAt: day(1) } } } });
}, 60_000);
afterAll(async () => {
  await db.homeworkItem.deleteMany({ where: { cohortId: COHORT, opensAfterId: { not: null } } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

it("leaves out a section whose cohort is deleted while the list is read", async () => {
  const half = { section: { findMany: async (query: object) => (await db.section.findMany(query)).map((row) => (row.id === sections.friday ? { ...row, semester: null } : row)) } } as unknown as typeof db;
  expect(here(await docsPlaces(db, await viewer("Staff"), WEB_STAFF, now))).toContain("friday TRACK_STAFF");
  expect(here(await docsPlaces(half, await viewer("Staff"), WEB_STAFF, now))).toEqual(["tuesday TRACK_STAFF"]);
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

it("knows someone's tracks for the menu", async () => {
  const tracksOf = async (name: string, { who = NOBODY, at = now } = {}) => docsTracks(await viewer(name, at), who);
  for (const name of ["Ana", "Ta", "Teacher"]) expect(await tracksOf(name), name).toEqual(["WEB_DEV"]);
  for (const name of ["Dee", "Data", "Was"]) expect(await tracksOf(name), name).toEqual(["DATA_SCIENCE"]);
  expect([...(await tracksOf("Both"))].sort()).toEqual(["DATA_SCIENCE", "WEB_DEV"]);
  for (const name of ["Alone", "Dropped", "Staff"]) expect(await tracksOf(name), name).toEqual([]);
  expect(await tracksOf("Staff", { who: WEB_STAFF })).toEqual(["WEB_DEV"]);
});

it("lets the staff of a track read what's published, without the homework, the drafts or the page for class", async () => {
  const places = (await placesOf("Staff", { who: WEB_STAFF })).filter(({ semesterId }) => semesterId === SPRING);
  expect(here(places)).toEqual(["friday TRACK_STAFF", "tuesday TRACK_STAFF"]);
  expect(places.every(({ seesDrafts, mayShow, hasHomework }) => !seesDrafts && !mayShow && !hasHomework)).toBe(true);
  expect(await loadHomework(db, places[0]!, ids.Staff!, now)).toBeNull();
  // An Admin has no track of their own by that role.
  expect(await placesOf("Staff", { who: { ...WEB_STAFF, staffRoles: ["ADMIN"] } })).toEqual([]);
});

it("lets an instructor look into a semester that comes, and nobody else", async () => {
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
  expect(await open("Teacher")).toMatchObject({ drafts: [3, 9], open: { week: 3, text: { title: "Queues", draft: true } } });
  for (const name of ["Ana", "Ta"]) expect(await open(name), name).toMatchObject({ drafts: [], open: { week: 3, text: null } });
  // The page for class asks without drafts, for an instructor too.
  expect(await open("Teacher", { drafts: false })).toMatchObject({ drafts: [], open: { text: null } });
  // A draft of a week without a class doesn't make a stop for anyone else.
  expect((await open("Ana")).line.stops.map(({ week }) => week)).toEqual([1, 2, 3, 4, 5]);
  expect((await open("Teacher")).line.stops.at(-1)!.week).toBe(9);
  expect(pageOf(file, "ladder", false)).toBeNull();
  expect(pageOf(file, "ladder", true)).toEqual({ body: "Later.", draft: true });
  expect(pageOf(file, "interview-prep", true)).toBeNull();
});

it("shows each section its own class, speaker and note", async () => {
  expect((await open("Ana", { wanted: 2 })).open).toMatchObject({ at: day(2), inPerson: false, text: { speakers: ["Sam Sample"], notes: [], draft: false } });
  expect((await open("Ta", { wanted: 2 })).open).toMatchObject({ inPerson: true, text: { speakers: ["Robin Example"], notes: ["Room 5"] } });
  expect((await open("Ana")).open).toMatchObject({ sprint: "Sprint 1, week 1 of 2" });
});

it("puts homework with a week, and only what everyone has on the page for class", async () => {
  const [ana] = await placesOf("Ana");
  expect((await loadHomework(db, ana!, ids.Ana!, now))!.find(({ week }) => week === 3)).toMatchObject({ due: day(4), items: [{ title: "For everyone", progress: "not-started", optional: false }, { title: "Only for prep", optional: true }], waiting: [{ slug: "first" }] });
  const [teacher] = await placesOf("Teacher");
  expect(await loadClassHomework(db, teacher!, 3, now)).toEqual({ due: day(4), items: [{ slug: "first", title: "For everyone", kind: "WRITING", quiz: false }] });
  expect(await loadClassHomework(db, teacher!, 4, now)).toEqual({ due: day(5), items: [] });
});

it("links to the syllabus, and to the class docs only for a track whose file is here", async () => {
  const links = async (name: string, who: Who) => {
    const theirs = await viewer(name);
    return linksToDocs(theirs, who, hasHomework(who.roles, theirs));
  };
  const as = (...roles: Who["roles"][number][]): Who => ({ ...NOBODY, roles });
  for (const name of ["Ana", "Both"]) expect(await links(name, as("FELLOW")), name).toEqual({ syllabus: true, docs: true });
  expect(await links("Ta", as("MENTOR", "TA"))).toEqual({ syllabus: true, docs: true });
  expect(await links("Staff", WEB_STAFF)).toEqual({ syllabus: true, docs: true });
  // Their track has no syllabus yet.
  expect(await links("Dee", as("FELLOW"))).toEqual({ syllabus: false, docs: false });
  // Without a section the syllabus says what's missing.
  expect(await links("Alone", as("FELLOW"))).toEqual({ syllabus: true, docs: false });
  expect(await links("Staff", { ...WEB_STAFF, staffRoles: ["ADMIN"] })).toEqual({ syllabus: false, docs: false });
});

it("tells a fellow's dashboard what class is about now", async () => {
  const own = async (name: string, at = now) => loadOwnClasses(db, await viewer(name, at), NOBODY, at);
  const docs = [{ href: "/class-docs/homework-guide", title: "Homework guide" }, { href: "/class-docs/ladder", title: "Fellow ladder" }, { href: "/class-docs/interview-prep", title: "Interview prep" }];
  expect(await own("Ana")).toEqual([{ track: "WEB_DEV", syllabus: { href: "/syllabus", title: expect.stringMatching(/^Week 3: /), thisWeek: true, next: expect.stringMatching(/^The next class is Week 4, /) }, docs }]);
  expect(await own("Ana", day(0))).toMatchObject([{ syllabus: { title: expect.stringMatching(/^Week 1: /), thisWeek: false, next: expect.stringMatching(/^The first class is Week 1, /) } }]);
  // The other track of this one has no syllabus, and they aren't a fellow in it.
  expect(await own("Both")).toMatchObject([{ track: "WEB_DEV", syllabus: { href: "/syllabus" }, docs }]);
  for (const name of ["Dee", "Alone", "Dropped", "Ta", "Teacher", "Staff"]) expect(await own(name), name).toEqual([]);
});
