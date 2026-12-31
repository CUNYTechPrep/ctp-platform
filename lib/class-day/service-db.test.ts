// The class of today on a dashboard, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters } from "../dev-data/test-cohort";
import { readSyllabus } from "../class-docs/syllabus-file";
import { loadHomeworkViewer } from "../homework/access";
import { loadClassDay } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `classday-${RUN}`;
const starts = new Date("2096-02-10T20:00:00Z");
const hours = (count: number) => new Date(starts.getTime() + count * 60 * 60 * 1000);
const ids: Record<string, string> = {};
let section = "";
let classId = "";
let quiz = { item: "", version: "" };

const who = { roles: ["MENTOR" as const], staffRoles: [], extraPermissions: [] };
const open = async (name: string, at: Date, syllabus?: string) => loadClassDay(db, await loadHomeworkViewer(db, { id: ids[name]!, githubLogin: `${name}-${RUN}` }, at), who, at, syllabus === undefined ? undefined : () => readSyllabus(syllabus));
const texts = async (name: string, at: Date) => (await open(name, at)).map(({ links }) => links.map(({ text }) => text));

beforeAll(async () => {
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2095-09-01", SPRING: "2096-01-25" }) } });
  for (const [name, slug] of [["ta", "friday"], ["teacher", "friday"], ["fellow", "friday"], ["other", "tuesday"]] as const) {
    const role = name === "teacher" ? "INSTRUCTOR" : name === "fellow" ? "FELLOW" : "TA";
    const { id } = await db.section.upsert({ where: { semesterId_slug: { semesterId: inSemester(COHORT).semesterId, slug } }, update: {}, create: { ...inSemester(COHORT), name: slug, slug }, select: { id: true } });
    if (slug === "friday") section = id;
    ids[name] = (await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`, ...(role === "FELLOW" ? { role } : { role: "MENTOR" as const, ...teaches(role) }) } })).id;
    await db.sectionMember.create({ data: { sectionId: id, githubLogin: `${name}-${RUN}`, role, userId: ids[name]! } });
  }
  classId = (await db.classSession.create({ data: { sectionId: section, week: 3, startsAt: starts } })).id;
  const item = await db.homeworkItem.create({ data: { ...inSemester(COHORT), week: 3, position: 1, slug: "quiz", kind: "QUESTIONS", quiz: true, sheetHeading: "Quiz", versions: { create: { number: 1, title: "Quiz", prompt: "Say it", contentHash: "quiz" } } }, select: { id: true, versions: { select: { id: true } } } });
  quiz = { item: item.id, version: item.versions[0]!.id };
  await db.team.create({ data: { ...inSemester(COHORT), track: "WEB_DEV", sectionId: section, name: "Owls" } });
}, 60_000);
afterAll(async () => {
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

it("is there from an hour before class until a day after, for whoever looks after the section", async () => {
  expect(await open("ta", hours(-1.1))).toEqual([]);
  expect(await open("ta", hours(-0.9))).toMatchObject([{ id: classId, week: 3, section: "friday", over: false, confirmed: false }]);
  expect(await open("ta", hours(24.1))).toEqual([]);
  for (const name of ["fellow", "other"]) expect(await open(name, hours(0))).toEqual([]);
});

it("has the quiz for an instructor only, until it's closed", async () => {
  expect(await texts("ta", hours(0))).toEqual([["Mark attendance", "Show the syllabus"]]);
  const [day] = await open("teacher", hours(0));
  expect(day!.links).toEqual([
    { href: `/teaching/attendance/${classId}`, text: "Mark attendance" },
    { href: expect.stringMatching(/^\/class-docs\/show\?semester=.+&section=friday&week=3$/), text: "Show the syllabus" },
    { href: `/admin/homework/${quiz.version}`, text: "Open the quiz" },
  ]);
  await db.quizClosing.create({ data: { itemId: quiz.item, sectionId: section, closedAt: starts } });
  expect(await texts("teacher", hours(0))).toEqual([["Mark attendance", "Show the syllabus"]]);
});

it("has what the class is made of, and tells only an instructor when the syllabus doesn't say", async () => {
  const about = async (name: string, syllabus: string, at = hours(0)) => (await open(name, at, syllabus)).map(({ parts, noParts }) => [parts, noParts && noParts.replace(/semester=[^&]+/, "semester=x")]);
  const add = "/class-docs?semester=x&section=friday&week=3#open-week";
  const week = "## Week 3: Kites\n\n- Class: Standup, Flying\n- Class (Tuesday): Folding";
  for (const name of ["ta", "teacher"]) expect(await about(name, week), name).toEqual([[["Standup", "Flying"], null]]);
  for (const missing of ["", "## Week 3: Kites", "## Week 2: Boats\n\n- Class: Standup", "## Week 3: Kites\n\n- Class (Tuesday): Folding", "## Week 3: Kites\n\n- Clas: Standup"]) {
    expect(await about("teacher", missing), missing).toEqual([[[], add]]);
    expect(await about("ta", missing), missing).toEqual([[[], null]]);
  }
  // A draft doesn't come out here either, and after class it's about the notes.
  for (const name of ["ta", "teacher"]) expect(await about(name, `${week}\n- Draft`), name).toEqual([[[], null]]);
  expect(await about("teacher", week, hours(4))).toEqual([[[], null]]);
});

it("has no syllabus for a track that has none here", async () => {
  const place = { ...inSemester(COHORT), track: "DATA_SCIENCE" as const };
  ids.data = (await db.user.create({ data: { name: "data", email: `data-${RUN}@ctp-test.example`, role: "MENTOR", ...teaches("TA", "DATA_SCIENCE") } })).id;
  await db.section.create({ data: { ...place, name: "data", slug: "data", classSessions: { create: { week: 3, startsAt: starts } }, members: { create: { githubLogin: `data-${RUN}`, role: "TA", userId: ids.data } } } });
  expect(await texts("data", hours(0))).toEqual([["Mark attendance"]]);
});

it("goes on to the notes after class, and drops attendance once it's confirmed", async () => {
  expect(await open("ta", hours(4))).toMatchObject([{ over: true, links: [{ text: "Confirm attendance" }, { href: `/me/teams/work?section=${section}&week=3&notes=open`, text: "Write team notes" }] }]);
  await db.classSession.update({ where: { id: classId }, data: { confirmedAt: hours(3) } });
  expect(await texts("ta", hours(4))).toEqual([["Write team notes"]]);
  await db.team.deleteMany({ where: { cohortId: COHORT } });
  expect(await open("ta", hours(4))).toEqual([]);
});
