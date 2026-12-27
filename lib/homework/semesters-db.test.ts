// Homework in the two semesters of one cohort, against the local Postgres (DATABASE_URL): both have a week 12, and
// what a TA and an instructor open ends with their semester. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { inSemester, twoSemesters, teaches } from "../dev-data/test-cohort";
import type { TermName } from "../semesters";
import { canPublish, canReadSubmission, loadHomeworkViewer, newestPlaces, reviewSections } from "./access";
import { loadWeeks } from "./fellow";
import { loadSectionGrid } from "./review";
import { saveSections, sectionsSchema } from "./sections";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;

const RUN = randomUUID().slice(0, 8);
const COHORT = `year-${RUN}`;
const [FALL, SPRING] = [new Date("2093-11-20T17:00:00Z"), new Date("2094-02-01T17:00:00Z")];
const ids: Record<string, string> = {};
const viewer = async (name: string, now: Date) => loadHomeworkViewer(db, await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }), now);
const TERMS = [["FALL", `${COHORT}-fall`, "2093-11-19"], ["SPRING", COHORT, "2094-04-15"]] as const;

beforeAll(async () => {
  for (const name of ["fellow", "fallTa", "teacher"]) ids[name] = (await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`.toLowerCase(), emailVerified: true, githubLogin: `${name}-${RUN}`.toLowerCase(), role: name === "fellow" ? "FELLOW" : "MENTOR", ...(name === "fellow" ? {} : teaches(name === "teacher" ? "INSTRUCTOR" : "TA")) } })).id;
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } });
  await db.cohortMembership.create({ data: { userId: ids.fellow!, cohortId: COHORT, role: "FELLOW" } });
  for (const [term, semester, day] of TERMS) {
    const members = [["fellow", "FELLOW"], ...(term === "FALL" ? [["fallTa", "TA"], ["teacher", "INSTRUCTOR"]] : [])].map(([name, role]) => ({ github: `${name}-${RUN}`, role }));
    // An older file, which calls the semester a cohort.
    const file = { [term === "FALL" ? "semester" : "cohort"]: semester, sections: [{ name: "Friday", slug: "friday", classes: [{ week: 12, startsAt: `${day}T20:00:00Z` }], members }] };
    expect(await saveSections(db, sectionsSchema.parse(file))).toMatchObject({ ok: true });
    await db.homeworkItem.create({ data: { ...inSemester(COHORT, term), week: 12, position: 1, slug: "last-one", kind: "WRITING", sheetHeading: "last-one", versions: { create: { number: 1, title: `${term} week 12`, prompt: "Say it", contentHash: "last-one", publishedAt: new Date("2093-09-01") } } } });
  }
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { OR: [{ targetId: { in: Object.values(ids) } }, { targetType: "section", targetId: { in: (await db.section.findMany({ where: { cohortId: COHORT }, select: { id: true } })).map(({ id }) => id) } }] } });
  await db.cohort.delete({ where: { id: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

it("shows a fellow week 12 of the semester that's running", async () => {
  const titles = async (now: Date) => {
    const place = (await viewer("fellow", now)).places[0]!;
    return (await loadWeeks(db, place, ids.fellow!, now)).map(({ week, items }) => [week, items.map(({ title }) => title)]);
  };
  expect(await titles(FALL)).toEqual([[12, ["FALL week 12"]]]);
  expect(await titles(SPRING)).toEqual([[12, ["SPRING week 12"]]]);
  expect(newestPlaces(await viewer("fellow", FALL))).toHaveLength(1);
});

it("has the homework and the fellows of its own semester in a section's list", async () => {
  for (const [term] of TERMS) {
    const section = await db.section.findFirstOrThrow({ where: inSemester(COHORT, term), select: { id: true, name: true, slug: true, cohortId: true, semesterId: true, track: true } });
    expect((await loadSectionGrid(db, { ...section, mayAnswer: true }, null, SPRING)).columns.map(({ title }) => title)).toEqual([`${term} week 12`]);
  }
});

it("ends for a TA and an instructor of fall when spring starts", async () => {
  const work = (term: TermName) => ({ userId: ids.fellow!, authorClosed: false, semesterId: inSemester(COHORT, term).semesterId, track: "WEB_DEV" as const, sectionId: null, authorSections: [] });
  const teacher = await viewer("teacher", FALL);
  expect([canPublish(teacher, work("FALL")), canPublish(teacher, work("SPRING"))]).toEqual([true, false]);
  expect([canReadSubmission(teacher, work("FALL")), canReadSubmission(teacher, work("SPRING"))]).toEqual([true, false]);
  for (const name of ["fallTa", "teacher"]) {
    expect(await reviewSections(db, await viewer(name, FALL))).toMatchObject([{ semesterId: work("FALL").semesterId }]);
    expect(await reviewSections(db, await viewer(name, new Date("2094-01-25T04:59:00Z")))).toHaveLength(1);
    expect(await reviewSections(db, await viewer(name, new Date("2094-01-25T05:00:00Z")))).toEqual([]);
  }
});
