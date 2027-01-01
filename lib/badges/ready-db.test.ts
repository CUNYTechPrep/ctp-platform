// The list of who's ready to be looked at for the next level, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { loadManager, type Manager } from "../admin/managers";
import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { NO_CLAIMS } from "../homework/entry";
import { excuseOldWork } from "../homework/late-joiner";
import { loadSectionGrid } from "../homework/review";
import { wordsOf } from "./feedback";
import { loadNotes, sendNote } from "./promotion-notes";
import { changeBadge, listBadgeHolders, loadBadgeHolder } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `ready-${RUN}`;
/** Fridays. Everything of the first sprint, Weeks 3 and 4, is due with the class of Week 5. */
const day = (week: number, hours = 0) => new Date(Date.UTC(2095, 1, 4 + (week - 1) * 7, 20 + hours));
const now = day(5, 1);
/** Right after the first promotion call, in Week 6. */
const call = day(6, 1);
const ids: Record<string, string> = {};
const items: { id: string; week: number; kind: string; interviewPrep: boolean; versionId: string }[] = [];
let friday = "";
let tuesday = "";
const web: Manager = { roles: ["STAFF"], staffRoles: ["WEB_DEV"], extraPermissions: [], teaches: [] };
const data: Manager = { ...web, staffRoles: ["DATA_SCIENCE"] };
const list = async (more = {}, manager = web, at = now) => (await listBadgeHolders(db, { manager, now: at, filters: { q: RUN, ready: true, ...more } })).rows.map(({ name }) => name.split(" ")[0]);
const open = (name: string, at = now) => loadBadgeHolder(db, ids[name]!, { manager: web, now: at, filters: { q: RUN, ready: true } });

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
/** Goes on once something waits for a lock with this in its query. */
async function untilItWaits(query: string) {
  for (let tries = 0; tries < 80; tries++) {
    const waiting = await db.$queryRaw<unknown[]>`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE ${`%${query}%`}`;
    if (waiting.length > 0) return;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error(`Nothing waited for a lock with ${query}`);
}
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

it("excuses someone who joined late from everything before that week at once, and takes it back", async () => {
  const change = { actorId: ids.Teacher!, userId: ids.Eli!, joined: 5 as number | null, seen: 1 };
  const late = async () => (await open("Eli"))!.late!;
  // Only one is missing. The ones of this week are still ahead, so whoever joined in Week 5 has those to do.
  expect(await late()).toEqual({ work: [{ week: 2, count: 1, refused: 0 }, { week: 5, count: 2, refused: 0 }], weeks: [3, 4, 5], given: 0 });
  // Not from a fellow, not for yourself, and not when the page said another number.
  for (const actorId of [ids.Bo!, ids.Eli!]) expect(await excuseOldWork(db, { ...change, actorId }, now)).toMatchObject({ ok: false, status: 404 });
  expect(await excuseOldWork(db, { ...change, seen: 3 }, now)).toMatchObject({ ok: false, status: 409 });
  expect(await db.excuseRequest.count({ where: { userId: ids.Eli! } })).toBe(0);

  expect(await excuseOldWork(db, { ...change, note: "Came from the waiting list" }, now)).toEqual({ ok: true, count: 1 });
  expect(await list()).toContain("Eli");
  expect(await late()).toEqual({ work: [{ week: 5, count: 2, refused: 0 }], weeks: [], given: 1 });
  // Nobody asked, so there's nothing to read under the requests.
  const section = { id: friday, slug: "friday", name: "Friday", cohortId: COHORT, semesterId: (await db.section.findUniqueOrThrow({ where: { id: friday } })).semesterId, track: "WEB_DEV" as const, mayAnswer: true };
  expect((await loadSectionGrid(db, section, null, now)).excuses).toEqual([]);

  // Someone else excused more since the page was opened, so the question was about another number.
  expect(await excuseOldWork(db, { ...change, joined: null, seen: 2 }, now)).toMatchObject({ ok: false, status: 409 });
  expect(await late()).toMatchObject({ given: 1 });
  expect(await excuseOldWork(db, { ...change, joined: null }, now)).toEqual({ ok: true, count: 1 });
  expect(await excuseOldWork(db, { ...change, joined: null }, now)).toMatchObject({ ok: false, status: 409 });
  expect(await list()).not.toContain("Eli");
  const log = await db.auditLog.findMany({ where: { targetId: ids.Eli!, action: { startsWith: "excuse." } }, orderBy: { createdAt: "asc" }, select: { action: true, metadata: true, note: true, scopes: true } });
  expect(log).toEqual([
    { action: "excuse.old_work", metadata: { count: 1, sectionId: friday, week: 5, refused: 0 }, note: "Came from the waiting list", scopes: ["track:WEB_DEV"] },
    { action: "excuse.old_work_taken_back", metadata: { count: 1, sectionId: friday }, note: null, scopes: ["track:WEB_DEV"] },
  ]);
});

it("says yes to what they asked about too, and keeps their reason", async () => {
  const { id } = items.find(({ week, kind }) => week === 2 && kind === "CODE")!;
  await db.excuseRequest.create({ data: { itemId: id, userId: ids.Eli!, reason: "A private reason", status: "ASKED" } });
  expect(await excuseOldWork(db, { actorId: ids.Teacher!, userId: ids.Eli!, joined: 3, seen: 1 }, now)).toEqual({ ok: true, count: 1 });
  expect(await db.excuseRequest.findMany({ where: { userId: ids.Eli! }, select: { status: true, reason: true, decidedById: true } })).toEqual([{ status: "APPROVED", reason: "A private reason", decidedById: ids.Teacher }]);
  // They asked for it, so their TA answers it, and it isn't in what can be taken back here.
  expect((await open("Eli"))!.late!.given).toBe(0);
  await db.excuseRequest.deleteMany({ where: { userId: ids.Eli! } });
});

it("says yes to what they got a no for, only when the page said so, and writes down how many", async () => {
  const { id } = items.find(({ week, kind }) => week === 2 && kind === "CODE")!;
  await db.excuseRequest.create({ data: { itemId: id, userId: ids.Eli!, reason: "A private reason", status: "DECLINED" } });
  const change = { actorId: ids.Teacher!, userId: ids.Eli!, joined: 3, seen: 1 };
  expect((await open("Eli"))!.late!.work[0]).toEqual({ week: 2, count: 1, refused: 1 });
  expect(await excuseOldWork(db, change, now)).toMatchObject({ ok: false, status: 409 });
  expect(await excuseOldWork(db, { ...change, refused: 1 }, now)).toEqual({ ok: true, count: 1 });
  expect(await db.auditLog.findFirst({ where: { targetId: ids.Eli!, action: "excuse.old_work" }, orderBy: { createdAt: "desc" }, select: { metadata: true } })).toEqual({ metadata: { count: 1, sectionId: friday, week: 3, refused: 1 } });
  await db.excuseRequest.deleteMany({ where: { userId: ids.Eli! } });
});

it("excuses a quiz from an old week that nobody closed, because it holds them up too", async () => {
  const quiz = await add(2, "QUESTIONS", { quiz: true });
  try {
    expect((await open("Eli"))!.late!.work[0]).toEqual({ week: 2, count: 2, refused: 0 });
    expect(await excuseOldWork(db, { actorId: ids.Teacher!, userId: ids.Eli!, joined: 3, seen: 2 }, now)).toEqual({ ok: true, count: 2 });
    expect(await list()).toContain("Eli");
  } finally {
    await db.excuseRequest.deleteMany({ where: { userId: ids.Eli! } });
    await takeAway(quiz);
  }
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

it("puts a note on their page once it's sent, and only then", async () => {
  const { semesterId, sprint, draft } = (await open("Ana", call))!.write!;
  expect(draft).toMatch(/^Where you are\nYou're at FE1 after Weeks 3 and 4\./);
  const own = () => loadNotes(db, ids.Ana!, [semesterId]);
  const send = (text: string, { by = "Teacher", to = "Ana", seen = null as string | null, of = sprint, at = call, star = "" } = {}) => sendNote(db, { actorId: ids[by]!, userId: ids[to]!, semesterId, sprint: of, text, northStar: star, seen }, at);
  expect(await own()).toEqual([]);
  // Not from a fellow, not to yourself, and not about a sprint whose demo is still ahead.
  for (const by of ["Bo", "Ana"]) expect(await send("Hello", { by })).toMatchObject({ ok: false, status: 404 });
  expect(await send("Hello", { of: 2 })).toMatchObject({ ok: false, status: 409 });
  expect(await send("Hello", { of: 9 })).toMatchObject({ ok: false, status: 409 });

  expect(await send("Break it into issues.")).toEqual({ ok: true, sentAt: call.toISOString() });
  expect(await own()).toMatchObject([{ sprint: 1, weeks: [3, 4], text: "Break it into issues." }]);
  expect((await open("Ana", call))!.notes).toHaveLength(1);
  expect(await loadNotes(db, ids.Ana!, [semesterId], () => false)).toEqual([]);
  // Someone who hasn't read it can't write over it.
  expect(await send("Something else")).toMatchObject({ ok: false, status: 409 });
  const seen = call.toISOString();
  expect(await send("Break the next one into issues.", { seen, at: day(6, 2) })).toEqual({ ok: true, sentAt: day(6, 2).toISOString() });
  const without = async () => (await listBadgeHolders(db, { manager: web, now, filters: { q: RUN, noStar: true } })).rows.map(({ id }) => id);
  expect(await without()).toContain(ids.Ana);
  // Only the North Star is new, and that's a change too.
  expect(await send("Break the next one into issues.", { seen: day(6, 2).toISOString(), star: "Run the weekly review.", at: day(6, 3) })).toMatchObject({ ok: true });
  expect(await own()).toMatchObject([{ northStar: "Run the weekly review." }]);
  const left = await without();
  expect(left).not.toContain(ids.Ana);
  expect(left.length).toBeGreaterThan(0);
  expect(await send("Break the next one into issues.", { seen: day(6, 3).toISOString(), star: "Run the weekly review.", at: day(6, 4) })).toEqual({ ok: true, sentAt: day(6, 3).toISOString() });
  expect(await send("", { seen: day(6, 3).toISOString() })).toEqual({ ok: true, sentAt: null });
  expect(await own()).toEqual([]);

  const log = await db.auditLog.findMany({ where: { targetId: ids.Ana!, action: { startsWith: "evidence.summary" } }, orderBy: { createdAt: "asc" }, select: { action: true, metadata: true, scopes: true } });
  expect(log.map(({ action }) => action)).toEqual(["evidence.summary_sent", "evidence.summary_changed", "evidence.summary_changed", "evidence.summary_taken_back"]);
  expect(log[0]).toMatchObject({ metadata: { sprint: 1, track: "WEB_DEV" }, scopes: ["track:WEB_DEV"] });
  expect(JSON.stringify(log)).not.toMatch(/issues|review/);
});

it("writes the note for the sprint whose demo came last", async () => {
  const at = async (when: Date) => (await loadBadgeHolder(db, ids.Ana!, { manager: web, now: when, filters: { q: RUN } }))!;
  // Weeks 3 and 4 are over, and their demo is in Week 6.
  expect((await at(now)).write).toBeNull();
  expect((await at(day(6, -1))).write).toBeNull();
  expect((await at(call)).write).toMatchObject({ sprint: 1, weeks: [3, 4] });
  expect((await at(day(7, 1))).write).toMatchObject({ sprint: 1 });
  const { write } = await at(day(8, 1));
  expect(write).toMatchObject({ sprint: 2, weeks: [5, 6] });
  expect(write!.draft).toMatch(/^Where you are\nYou're at FE1 after Weeks 5 and 6\./);
  const send = (when: Date) => sendNote(db, { actorId: ids.Teacher!, userId: ids.Ana!, semesterId: write!.semesterId, sprint: 2, text: "Good demo.", northStar: "Run the next planning.", seen: null }, when);
  expect(await send(day(8, -1))).toMatchObject({ ok: false, status: 409 });
  expect(await send(day(8, 1))).toMatchObject({ ok: true });
  await db.promotionNote.deleteMany({ where: { userId: ids.Ana! } });
});

it("sends the note after a demo in the section they were in before", async () => {
  // Tuesday had its demo of Week 6 already, and Friday's is a day later.
  await db.classSession.updateMany({ where: { sectionId: friday, week: 6 }, data: { startsAt: day(6, 24) } });
  const { id } = await db.classSession.findFirstOrThrow({ where: { sectionId: tuesday, week: 6 }, select: { id: true } });
  const semesterId = (await open("Ana", day(7, 1)))!.write!.semesterId;
  const send = () => sendNote(db, { actorId: ids.Teacher!, userId: ids.Ana!, semesterId, sprint: 1, text: "Good demo.", northStar: "", seen: null }, day(6, 1));
  expect(await send()).toMatchObject({ ok: false, status: 409 });
  await db.classSession.update({ where: { id }, data: { confirmedAt: day(6, 0.5), marks: { create: { userId: ids.Ana!, state: "HERE" } } } });
  expect(await send()).toMatchObject({ ok: true });
  await db.promotionNote.deleteMany({ where: { userId: ids.Ana! } });
  await db.classSession.update({ where: { id }, data: { confirmedAt: null, marks: { deleteMany: {} } } });
  await db.classSession.updateMany({ where: { sectionId: friday, week: 6 }, data: { startsAt: day(6) } });
});

it("says what nobody has read, and leaves what's needed out of the note until then", async () => {
  expect((await open("Ana", call))!.write!.draft).toContain("Still needed for FE2");
  const entry = { userId: ids.Ana!, item: { kind: "ENTRY" as const, week: 4 } };
  await db.submission.updateMany({ where: entry, data: { claims: { ...NO_CLAIMS, ownership: { text: "I flagged a slip early.", link: "" } } } });
  const { unread, write } = (await open("Ana", call))!;
  expect(unread).toEqual([{ id: "ownership", week: 4, changed: false }]);
  expect(write!.draft).toBe("Where you are\nYou're at FE1 after Weeks 3 and 4.");
  await db.submission.updateMany({ where: entry, data: { claims: NO_CLAIMS } });
});

it("asks only whoever teaches them to check in", async () => {
  await db.submission.updateMany({ where: { userId: ids.Cy!, item: { kind: "ENTRY", week: { in: [3, 4] } } }, data: { claims: { ...NO_CLAIMS, kudos: { noOne: true, people: [] } } } });
  const teacher = (await loadManager(db, ids.Teacher!, now))!;
  const reasons = async (manager: Manager, name: string) => (await loadBadgeHolder(db, ids[name]!, { manager, now, filters: { q: RUN } }))!.checkIns;
  expect(await reasons(teacher, "Cy")).toEqual(["They wrote twice in a row that no one helped them.", "Nothing was accepted in Weeks 3 and 4."]);
  expect(await reasons(teacher, "Ana")).toHaveLength(1);
  // Staff of the track read the same entries, and don't get this.
  expect(await reasons(web, "Cy")).toEqual([]);
  expect((await listBadgeHolders(db, { manager: web, now, filters: { q: RUN, check: true } })).rows).toEqual([]);
  const rows = (await listBadgeHolders(db, { manager: teacher, taught: true, now, filters: { q: RUN, check: true } })).rows;
  // By name, whatever the reason.
  expect(rows.map(({ name }) => name.split(" ")[0])).toEqual(rows.map(({ name }) => name.split(" ")[0]).sort());
  expect(rows.find(({ id }) => id === ids.Cy)?.checkIns).toHaveLength(2);
  // Previous and Next go through the same list.
  const at = rows.findIndex(({ id }) => id === ids.Cy);
  const cy = await loadBadgeHolder(db, ids.Cy!, { manager: teacher, taught: true, now, filters: { q: RUN, check: true } });
  expect([cy?.previous?.id, cy?.next?.id]).toEqual([rows[at - 1]?.id, rows[at + 1]?.id]);
  expect(rows.length).toBeGreaterThan(1);
});

it("tells a TA of the section when nothing from the last sprint was accepted, once all of it is answered", async () => {
  const section = { id: tuesday, slug: "tuesday", name: "Tuesday", cohortId: COHORT, semesterId: (await db.section.findUniqueOrThrow({ where: { id: tuesday } })).semesterId, track: "WEB_DEV" as const, mayAnswer: true };
  const grid = async (at = now, mayAnswer = true) => (await loadSectionGrid(db, { ...section, mayAnswer }, 1, at)).rows.find(({ userId }) => userId === ids.Cy)?.noneAccepted ?? null;
  expect(await grid()).toEqual([3, 4]);
  // Not before the sprint is over, and not for a TA of another section.
  expect([await grid(day(5, -1)), await grid(now, false)]).toEqual([null, null]);
  const entry = await db.submission.findFirstOrThrow({ where: { userId: ids.Cy!, item: { kind: "ENTRY", week: 4 } } });
  const claims = { ...NO_CLAIMS, ownership: { text: "I flagged a slip early.", link: "" } };
  await db.submission.update({ where: { id: entry.id }, data: { claims } });
  // Nobody read this one, so that comes first.
  expect(await grid()).toBeNull();
  const answer = { submissionId: entry.id, part: "ownership", note: "Say what changed.", words: wordsOf(claims, "ownership"), claim: claims.ownership };
  await db.evidenceFeedback.create({ data: { ...answer, accepted: false, notYet: true, at: now } });
  expect(await grid()).toEqual([3, 4]);
  await db.evidenceFeedback.create({ data: { ...answer, accepted: true, level: 2, at: new Date(now.getTime() + 1) } });
  expect(await grid()).toBeNull();
  await db.evidenceFeedback.deleteMany({ where: { submissionId: entry.id } });
  // Someone who was excused from both isn't asked about it.
  const both = items.filter(({ week, kind }) => kind === "ENTRY" && (week === 3 || week === 4)).map(({ id: itemId }) => ({ itemId, userId: ids.Cy!, reason: "Sick", status: "APPROVED" as const }));
  await db.submission.update({ where: { id: entry.id }, data: { claims: NO_CLAIMS } });
  await db.excuseRequest.createMany({ data: both });
  expect(await grid()).toBeNull();
  await db.excuseRequest.deleteMany({ where: { userId: ids.Cy! } });
});

it("counts what was accepted in the section they came from", async () => {
  const section = { id: tuesday, slug: "tuesday", name: "Tuesday", cohortId: COHORT, semesterId: inSemester(COHORT).semesterId, track: "WEB_DEV" as const, mayAnswer: true };
  const none = async () => (await loadSectionGrid(db, section, 1, now)).rows.find(({ userId }) => userId === ids.Cy)?.noneAccepted ?? null;
  expect(await none()).toEqual([3, 4]);
  const only = await add(3, "ENTRY", { sectionId: friday });
  const claims = { ...NO_CLAIMS, ownership: { text: "I flagged a slip early.", link: "" } };
  const { id: submissionId } = await db.submission.create({ data: { userId: ids.Cy!, itemId: only, versionId: items.at(-1)!.versionId, status: "SUBMITTED", submittedAt: day(4, -1), claims } });
  await db.evidenceFeedback.create({ data: { submissionId, part: "ownership", accepted: true, notYet: false, level: 2, note: "", words: wordsOf(claims, "ownership"), claim: claims.ownership, at: now } });
  expect(await none()).toBeNull();
  await db.submission.delete({ where: { id: submissionId } });
  await takeAway(only);
});

it("asks again when a TA says no at the same moment", async () => {
  const { id: itemId } = items.find(({ week, kind }) => week === 2 && kind === "CODE")!;
  const { id } = await db.excuseRequest.create({ data: { itemId, userId: ids.Eli!, reason: "A private reason", status: "ASKED" } });
  const { excused } = await db.$transaction(async (tx) => {
    // As in answerExcuse.
    await tx.$queryRaw`SELECT id FROM excuse_requests WHERE id = ${id} FOR UPDATE`;
    const excused = excuseOldWork(db, { actorId: ids.Teacher!, userId: ids.Eli!, joined: 3, seen: 1 }, now);
    await untilItWaits("FROM excuse_requests WHERE");
    await tx.excuseRequest.update({ where: { id }, data: { status: "DECLINED" } });
    // In an object, because the transaction would wait for a promise on its own.
    return { excused };
  });
  expect(await excused).toMatchObject({ ok: false, status: 409 });
  expect(await db.excuseRequest.findUniqueOrThrow({ where: { id }, select: { status: true } })).toEqual({ status: "DECLINED" });
  await db.excuseRequest.delete({ where: { id } });
});

it("has nobody who was dropped, or isn't a fellow anymore", async () => {
  await db.cohortMembership.update({ where: { userId_cohortId: { userId: ids.Ana!, cohortId: COHORT } }, data: { droppedAt: now } });
  await db.user.update({ where: { id: ids.Cy! }, data: { role: "ALUMNI" } });
  await db.badge.create({ data: { userId: ids.Cy!, kind: "TPM" } });
  expect(await list()).toEqual(["Bo"]);
});
