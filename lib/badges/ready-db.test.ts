// The list of who's ready to be looked at for the next level, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { loadManager, type Manager } from "../admin/managers";
import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { changeBadge, listBadgeHolders, loadBadgeHolder } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `ready-${RUN}`;
/** Fridays. Everything of the first sprint, Weeks 3 and 4, is due with the class of Week 5. */
const day = (week: number, hours = 0) => new Date(Date.UTC(2095, 1, 4 + (week - 1) * 7, 20 + hours));
const now = day(5, 1);
const ids: Record<string, string> = {};
const items: { id: string; week: number; kind: string; interviewPrep: boolean; versionId: string }[] = [];
let friday = "";
let tuesday = "";
const web: Manager = { roles: ["STAFF"], staffRoles: ["WEB_DEV"], extraPermissions: [], teaches: [] };
const data: Manager = { ...web, staffRoles: ["DATA_SCIENCE"] };
const list = async (more = {}, manager = web, at = now) => (await listBadgeHolders(db, { manager, now: at, filters: { q: RUN, ready: true, ...more } })).rows.map(({ name }) => name.split(" ")[0]);
const open = (name: string) => loadBadgeHolder(db, ids[name]!, { manager: web, now, filters: { q: RUN, ready: true } });

async function add(week: number, kind: "CODE" | "ENTRY" | "QUESTIONS", more = {}) {
  const slug = `w${week}-${kind.toLowerCase()}-${items.length}`;
  const item = await db.homeworkItem.create({ data: { ...inSemester(COHORT), track: "WEB_DEV", week, position: items.length, slug, kind, sheetHeading: slug, ...more, versions: { create: { number: 1, title: slug, prompt: "Say it", contentHash: slug, publishedAt: day(week, -48) } } }, include: { versions: true } });
  items.push({ id: item.id, week, kind, interviewPrep: item.interviewPrep, versionId: item.versions[0]!.id });
  return item.id;
}
/** For one test only. */
const takeAway = (id: string) => db.homeworkItem.delete({ where: { id } }).then(() => void items.pop());

const turnIn = (name: string, wanted: (item: (typeof items)[number]) => boolean, late: (item: (typeof items)[number]) => boolean = () => false) =>
  db.submission.createMany({ data: items.filter(wanted).map((item) => ({ userId: ids[name]!, itemId: item.id, versionId: item.versionId, status: "SUBMITTED" as const, submittedAt: day(item.week + 1, late(item) ? 0.5 : -1) })) });
const move = (name: string, from: 1 | 2, to: 1 | 2) => changeBadge(db, { actorId: ids.Teacher!, userId: ids[name]!, change: { kind: "LEVEL", from, to } });

beforeAll(async () => {
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2094-09-01", SPRING: "2095-01-25" }) } });
  const section = async (slug: string) => (await db.section.create({ data: { ...inSemester(COHORT), track: "WEB_DEV", name: slug, slug, classSessions: { create: Array.from({ length: 8 }, (_, at) => ({ week: at + 1, startsAt: day(at + 1) })) } } })).id;
  [friday, tuesday] = [await section("friday"), await section("tuesday")];
  const make = async (name: string, sectionId: string | null, more = {}) => {
    const githubLogin = `${name.toLowerCase()}-${RUN}`;
    ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${githubLogin}@ctp-test.example`, githubLogin, emailVerified: true, role: "FELLOW", ...more } })).id;
    if (!sectionId) return;
    await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: COHORT, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
    await db.sectionMember.create({ data: { sectionId, githubLogin, role: "FELLOW", userId: ids[name]! } });
  };
  for (const name of ["Ana", "Bo", "Cy", "Dee", "Eli"]) await make(name, name === "Cy" ? tuesday : friday);
  await make("Teacher", null, { ...teaches("INSTRUCTOR"), role: "MENTOR" });
  await db.sectionMember.create({ data: { sectionId: friday, githubLogin: `teacher-${RUN}`, role: "INSTRUCTOR", userId: ids.Teacher! } });
  for (const week of [1, 2, 3, 4, 5]) for (const kind of ["CODE", "ENTRY"] as const) await add(week, kind);
  // Everyone here has a project, so this is optional for them.
  await add(3, "CODE", { interviewPrep: true });

  const due = ({ week, interviewPrep }: (typeof items)[number]) => week <= 4 && !interviewPrep;
  await turnIn("Ana", due);
  // Two late ones in the sprint are fine, and three aren't.
  await turnIn("Bo", due, ({ week }) => week === 3);
  await turnIn("Dee", due, ({ week, kind }) => week === 3 || (week === 4 && kind === "CODE"));
  await turnIn("Cy", due);
  // Only homework is missing, so the filter for entries wouldn't find it.
  await turnIn("Eli", (item) => due(item) && !(item.week === 2 && item.kind === "CODE"));
}, 60_000);
afterAll(async () => {
  await db.submission.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  await db.auditLog.deleteMany({ where: { targetId: { in: Object.values(ids) } } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

it("has who's done with everything, for the reader's own fellows", async () => {
  expect(await list()).toEqual(["Ana", "Bo", "Cy"]);
  expect(await list({}, web, day(5, -1))).toEqual([]);
  expect(await list({ section: friday })).toEqual(["Ana", "Bo"]);
  expect(await list({ q: `cy ${RUN}` })).toEqual(["Cy"]);
  expect(await list({}, data)).toEqual([]);
  const teacher = (await loadManager(db, ids.Teacher!, now))!;
  expect((await listBadgeHolders(db, { manager: teacher, taught: true, now, filters: { q: RUN, ready: true } })).rows.map(({ id }) => id)).toEqual([ids.Ana, ids.Bo, ids.Cy]);
});

it("has an entry that opens after other homework, for who turned that in", async () => {
  const missing = { ready: false, missing: true };
  expect(await list(missing)).toEqual([]);
  const later = await add(2, "ENTRY", { opensAfterId: items.find(({ week, kind }) => week === 2 && kind === "CODE")!.id });
  // Eli didn't turn in what it opens after, so it isn't there for them.
  expect(await list(missing)).toEqual(["Ana", "Bo", "Cy", "Dee"]);
  expect(await list()).toEqual([]);
  await takeAway(later);
});

it("counts an Interview Prep Task only for someone on a team without a project", async () => {
  expect(await list()).toContain("Ana");
  const team = await db.team.create({ data: { ...inSemester(COHORT), track: "WEB_DEV", name: "Unassigned", noProject: true, members: { create: { userId: ids.Ana!, joinedAt: day(1) } } } });
  expect(await list()).not.toContain("Ana");
  // It was due before they joined.
  await db.teamMember.updateMany({ where: { teamId: team.id }, data: { joinedAt: day(4, 1) } });
  expect(await list()).toContain("Ana");
  await db.team.delete({ where: { id: team.id } });
});

it("counts a quiz as missing once it's closed, before the rest of its week is due", async () => {
  const quiz = await add(5, "QUESTIONS", { quiz: true });
  expect(await list()).toEqual(["Ana", "Bo", "Cy"]);
  // Only in the Friday section.
  await db.quizClosing.create({ data: { itemId: quiz, sectionId: friday, closedAt: day(5, 0.5) } });
  expect(await list()).toEqual(["Cy"]);
  await takeAway(quiz);
});

it("takes an excuse for what's missing or late, once someone says yes", async () => {
  const [missing, late] = [items.find(({ week, kind }) => week === 2 && kind === "CODE")!, items.find(({ week, kind }) => week === 4 && kind === "CODE")!];
  const ask = (name: string, itemId: string) => db.excuseRequest.create({ data: { itemId, userId: ids[name]!, reason: "A private reason", status: "ASKED" } });
  const both = [await ask("Eli", missing.id), await ask("Dee", late.id)].map(({ id }) => id);
  expect(await list()).toEqual(["Ana", "Bo", "Cy"]);
  await db.excuseRequest.updateMany({ where: { id: { in: both } }, data: { status: "APPROVED" } });
  expect(await list()).toEqual(["Ana", "Bo", "Cy", "Dee", "Eli"]);
  await db.excuseRequest.deleteMany({ where: { id: { in: both } } });
});

it("lets go of someone who moves up, and Next still goes on from there", async () => {
  expect(await open("Bo")).toMatchObject({ previous: { id: ids.Ana }, next: { id: ids.Cy } });
  expect(await move("Bo", 1, 2)).toEqual({ ok: true });
  await db.badge.updateMany({ where: { userId: ids.Bo! }, data: { levelAt: now } });
  expect(await list()).toEqual(["Ana", "Cy"]);
  expect(await open("Bo")).toMatchObject({ badges: { level: 2 }, previous: { id: ids.Ana }, next: { id: ids.Cy } });
  expect(await open("Ana")).toMatchObject({ previous: null, next: { id: ids.Cy } });

  // The next sprint, Weeks 5 and 6, is over with the class of Week 7.
  await turnIn("Bo", ({ week }) => week === 5);
  expect(await list({}, web, day(7, -1))).toEqual([]);
  expect(await list({}, web, day(7))).toEqual(["Bo"]);

  expect(await move("Bo", 2, 1)).toEqual({ ok: true });
  expect(await list()).toEqual(["Ana", "Bo", "Cy"]);
});

it("has nobody who was dropped, or isn't a fellow anymore", async () => {
  await db.cohortMembership.update({ where: { userId_cohortId: { userId: ids.Ana!, cohortId: COHORT } }, data: { droppedAt: now } });
  await db.user.update({ where: { id: ids.Cy! }, data: { role: "ALUMNI" } });
  await db.badge.create({ data: { userId: ids.Cy!, kind: "TPM" } });
  expect(await list()).toEqual(["Bo"]);
});
