// Marking a class, who may, and what a fellow reads of it, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { fellowPlace, loadHomeworkViewer } from "../homework/access";
import { saveSections } from "../homework/sections";
import type { ClassChange } from "./marks";
import { askAboutClass, askedIn, changeClass, listClasses, loadClass, loadOutcomes, loadOwnClasses, loadRules, saveRules, unconfirmedIn } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `attend-${RUN}`;
const day = (week: number, hours = 0) => new Date(Date.UTC(2095, 1, 4 + (week - 1) * 7, 20 + hours));
const now = day(3, 1);
const ids: Record<string, string> = {};
const sections: Record<string, string> = {};
const classes: Record<string, string> = {};
const login = (name: string) => `${name.toLowerCase()}-${RUN}`;
const viewer = (name: string) => loadHomeworkViewer(db, { id: ids[name]!, githubLogin: login(name) }, now);
const placeOf = async (name: string) => fellowPlace(await viewer(name))!;
const change = async (what: ClassChange, { by = "Ta", week = 3, at = now, section = "friday" } = {}) => changeClass(db, await viewer(by), classes[`${section} ${week}`]!, what, at);
/** How many wait for an answer, in all of someone's sections. */
const asked = async (name: string) => (await askedIn(db, await viewer(name))).reduce((sum, { count }) => sum + count, 0);
/** Goes on once something waits for a lock with this in its query. */
async function untilItWaits(query: string) {
  for (let tries = 0; tries < 80; tries++) {
    const waiting = await db.$queryRaw<unknown[]>`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE ${`%${query}%`}`;
    if (waiting.length > 0) return;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error(`Nothing waited for a lock with ${query}`);
}
const markOf = async (name: string, week = 3) => (await loadClass(db, await viewer("Teacher"), classes[`friday ${week}`]!, now))!.people.find(({ userId }) => userId === ids[name])!.mark;
const markAll = async (state: "HERE" | "ABSENT" = "HERE") => {
  for (const name of ["Ana", "Bo", "Cy"]) await change({ do: "mark", userId: ids[name]!, state });
};

beforeAll(async () => {
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2094-09-01", SPRING: "2095-01-25" }) } });
  for (const [slug, track] of [["friday", "WEB_DEV"], ["tuesday", "WEB_DEV"], ["data", "DATA_SCIENCE"]] as const) {
    const section = await db.section.create({ data: { ...inSemester(COHORT), track, name: slug, slug, classSessions: { create: Array.from({ length: 5 }, (_, at) => ({ week: at + 1, startsAt: day(at + 1) })) } }, select: { id: true, classSessions: { select: { id: true, week: true } } } });
    sections[slug] = section.id;
    for (const { id, week } of section.classSessions) classes[`${slug} ${week}`] = id;
  }
  const make = async (name: string, section: string, role: "FELLOW" | "TA" | "INSTRUCTOR" = "FELLOW", track: "WEB_DEV" | "DATA_SCIENCE" = "WEB_DEV") => {
    ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${login(name)}@ctp-test.example`, githubLogin: login(name), emailVerified: true, ...(role === "FELLOW" ? { role } : { ...teaches(role, track), role: "MENTOR" as const }) } })).id;
    if (role === "FELLOW") await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: COHORT, role, ...withTracks(COHORT, { SPRING: track }) } });
    await db.sectionMember.create({ data: { sectionId: sections[section]!, githubLogin: login(name), role, userId: ids[name]! } });
  };
  for (const name of ["Ana", "Bo", "Cy"]) await make(name, "friday");
  await make("Dee", "data", "FELLOW", "DATA_SCIENCE");
  await make("Ta", "friday", "TA");
  await make("Other", "tuesday", "TA");
  await make("Teacher", "tuesday", "INSTRUCTOR");
  await make("Data", "data", "INSTRUCTOR", "DATA_SCIENCE");
  await db.sectionMember.create({ data: { sectionId: sections.friday!, githubLogin: `newcomer-${RUN}`, role: "FELLOW" } });
}, 60_000);
beforeEach(async () => {
  await db.attendanceMark.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  await db.attendanceException.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  await db.classSession.updateMany({ where: { sectionId: { in: Object.values(sections) } }, data: { confirmedAt: null, inPerson: false } });
  await db.auditLog.deleteMany({ where: { OR: [{ targetId: { in: [...Object.values(ids), ...Object.values(sections)] } }] } });
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { OR: [{ targetId: { in: [...Object.values(ids), ...Object.values(sections)] } }] } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

it("opens a class for its own TA and the instructors of its track, and nobody else", async () => {
  const opens = async (name: string, id: string) => (await loadClass(db, await viewer(name), id, now)) !== null;
  for (const name of ["Ta", "Teacher"]) expect(await opens(name, classes["friday 3"]!), name).toBe(true);
  // Another section's TA reads its homework, and not who was there.
  for (const name of ["Other", "Data", "Ana"]) expect(await opens(name, classes["friday 3"]!), name).toBe(false);
  expect(await opens("Data", classes["data 3"]!)).toBe(true);
  for (const by of ["Other", "Data", "Ana"]) expect(await change({ do: "mark", userId: ids.Ana!, state: "HERE" }, { by })).toMatchObject({ ok: false, status: 404 });
  // Someone from another class can't be marked in this one.
  expect(await change({ do: "mark", userId: ids.Dee!, state: "HERE" })).toMatchObject({ ok: false, status: 409 });
  expect(await db.attendanceMark.count({ where: { userId: { in: Object.values(ids) } } })).toBe(0);
  expect((await loadClass(db, await viewer("Ta"), classes["friday 3"]!, now))!.notHereYet).toEqual([`newcomer-${RUN}`]);
});

it("confirms a class only once every absence and camera has an answer", async () => {
  expect(await change({ do: "everyone-here" })).toMatchObject({ ok: true });
  await change({ do: "mark", userId: ids.Bo!, state: "ABSENT" });
  await change({ do: "camera", userId: ids.Cy!, off: true });
  expect((await markOf("Bo")).excused).toBeNull();
  expect(await change({ do: "confirm" })).toMatchObject({ ok: false, status: 409, message: "1 absence needs Excused or Unexcused and 1 camera needs Excused or Unexcused." });
  await change({ do: "excuse", userId: ids.Bo!, excused: false });
  await change({ do: "camera-excuse", userId: ids.Cy!, excused: true });
  expect(await loadOutcomes(db, [ids.Bo!], await placeOf("Bo"))).toEqual(new Map());
  expect(await change({ do: "confirm" })).toMatchObject({ ok: true, sheet: { confirmed: { by: `Ta ${RUN}` } } });
  const outcomes = await loadOutcomes(db, [ids.Ana!, ids.Bo!, ids.Cy!], await placeOf("Ana"));
  expect(["Ana", "Bo", "Cy"].map((name) => outcomes.get(ids[name]!))).toEqual([[{ week: 3, outcome: "here" }], [{ week: 3, outcome: "unexcused" }], [{ week: 3, outcome: "camera-excused" }]]);

  expect(await change({ do: "mark", userId: ids.Ana!, state: "LATE" })).toMatchObject({ ok: false, status: 409 });
  expect(await change({ do: "excuse", userId: ids.Bo!, excused: null })).toMatchObject({ ok: false, status: 409 });
  expect(await change({ do: "camera-excuse", userId: ids.Cy!, excused: null })).toMatchObject({ ok: false, status: 409 });
  expect(await change({ do: "excuse", userId: ids.Bo!, excused: true, reason: "A private reason" })).toMatchObject({ ok: true });
  // A better reason isn't a new answer, so the audit log has one line for both.
  expect(await change({ do: "excuse", userId: ids.Bo!, excused: true, reason: "Another private reason" })).toMatchObject({ ok: true });
  await change({ do: "open-again" });
  expect(await loadOutcomes(db, [ids.Bo!], await placeOf("Bo"))).toEqual(new Map());

  const log = await db.auditLog.findMany({ where: { targetId: { in: [ids.Bo!, sections.friday!] } }, orderBy: { createdAt: "asc" }, select: { action: true, metadata: true, scopes: true } });
  expect(log.map(({ action }) => action)).toEqual(["attendance.confirmed", "attendance.excused", "attendance.opened_again"]);
  for (const { scopes } of log) expect(scopes).toEqual(["track:WEB_DEV"]);
  expect(JSON.stringify(log)).not.toContain("private reason");
});

it("keeps an excuse from before the class, unless they come after all", async () => {
  const before = { at: day(2, 1) };
  expect(await change({ do: "mark", userId: ids.Ana!, state: "HERE" }, before)).toMatchObject({ ok: false, status: 409 });
  expect(await change({ do: "excuse", userId: ids.Ana!, excused: false }, before)).toMatchObject({ ok: false, status: 409 });
  for (const name of ["Ana", "Bo"]) expect(await change({ do: "excuse", userId: ids[name]!, excused: true, reason: "A family thing" }, before)).toMatchObject({ ok: true });
  expect(await loadOwnClasses(db, ids.Ana!, await placeOf("Ana"))).toContainEqual(expect.objectContaining({ week: 3, outcome: null, excusedAhead: true, reason: "A family thing" }));

  await change({ do: "everyone-here" });
  expect(await markOf("Ana")).toMatchObject({ state: null, excused: true });
  await change({ do: "mark", userId: ids.Bo!, state: "HERE" });
  expect(await change({ do: "confirm" }, { at: day(3, -0.5) })).toMatchObject({ ok: false });
  expect(await change({ do: "confirm" })).toMatchObject({ ok: true });
  const outcomes = await loadOutcomes(db, [ids.Ana!, ids.Bo!], await placeOf("Ana"));
  expect([outcomes.get(ids.Ana!), outcomes.get(ids.Bo!)]).toEqual([[{ week: 3, outcome: "excused" }], [{ week: 3, outcome: "here" }]]);
});

it("has no cameras in person, and takes a camera that can be off as excused", async () => {
  // A later class has how often it was on already.
  await db.attendanceMark.createMany({ data: [4, 5].map((week) => ({ classSessionId: classes[`friday ${week}`]!, userId: ids.Ana!, state: "HERE" as const, cameraShare: 85 })) });
  await change({ do: "exception", userId: ids.Ana!, kind: "CAMERA", off: false, untilWeek: 4 });
  expect([(await markOf("Ana", 4)).cameraShare, (await markOf("Ana", 5)).cameraShare]).toEqual([null, 85]);
  await db.attendanceMark.deleteMany({ where: { userId: ids.Ana!, classSessionId: { in: [4, 5].map((week) => classes[`friday ${week}`]!) } } });
  await markAll();
  for (const name of ["Ana", "Bo"]) await change({ do: "camera", userId: ids[name]!, off: true });
  expect([(await markOf("Ana")).cameraExcused, (await markOf("Bo")).cameraExcused]).toEqual([true, null]);
  await change({ do: "in-person", inPerson: true });
  expect(await change({ do: "camera", userId: ids.Cy!, off: true })).toMatchObject({ ok: false });
  expect(await change({ do: "confirm" })).toMatchObject({ ok: true });
  expect((await loadOutcomes(db, [ids.Bo!], await placeOf("Bo"))).get(ids.Bo!)).toEqual([{ week: 3, outcome: "here" }]);
  // It was until Week 4.
  const free = async (week: number) => (await loadClass(db, await viewer("Ta"), classes[`friday ${week}`]!, now))!.people.find(({ userId }) => userId === ids.Ana)!.cameraFree;
  expect([await free(2), await free(4), await free(5)]).toEqual([false, true, false]);
});

it("doesn't end an excuse of later classes from an older one", async () => {
  const pick = (week: number, untilWeek: number | null) => change({ do: "exception", userId: ids.Ana!, kind: "CAMERA", off: false, untilWeek }, { week });
  const free = async () => (await db.attendanceException.findFirst({ where: { userId: ids.Ana! }, select: { fromWeek: true, untilWeek: true } }))!;
  await pick(4, null);
  const sheet = (await loadClass(db, await viewer("Ta"), classes["friday 3"]!, now))!;
  expect(sheet.people.find(({ userId }) => userId === ids.Ana)).toMatchObject({ cameraFree: false, cameraFrom: 4, cameraUntil: null });
  // It goes on after the picked week, so how often their camera was on goes away in those classes too.
  await db.attendanceMark.create({ data: { classSessionId: classes["friday 5"]!, userId: ids.Ana!, state: "HERE", cameraShare: 85 } });
  await pick(3, 3);
  expect(await free()).toEqual({ fromWeek: 3, untilWeek: null });
  expect((await markOf("Ana", 5)).cameraShare).toBeNull();
  // In a class it's for already, the pick says when it ends.
  await pick(4, 4);
  expect(await free()).toEqual({ fromWeek: 3, untilWeek: 4 });
});

it("keeps the weeks of two excuses that are saved at the same time", async () => {
  const pick = (week: number) => change({ do: "exception", userId: ids.Ana!, kind: "CAMERA", off: false, untilWeek: week }, { week });
  const key = `attendance-exception:${sections.friday}:${ids.Ana}`;
  let both!: Promise<unknown>;
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))::text`;
    both = Promise.all([pick(3), pick(4)]);
    await untilItWaits("pg_advisory_xact_lock");
  }, { timeout: 10_000 });
  await both;
  expect(await db.attendanceException.findFirst({ where: { userId: ids.Ana! }, select: { fromWeek: true, untilWeek: true } })).toEqual({ fromWeek: 3, untilWeek: 4 });
});

it("says which classes were marked and not confirmed, once they're over", async () => {
  const open = async (name: string, at = new Date(day(3).getTime() + 4 * 60 * 60 * 1000)) => (await unconfirmedIn(db, await viewer(name), at)).map(({ week }) => week);
  expect(await open("Ta")).toEqual([]);
  await markAll();
  expect([await open("Ta"), await open("Teacher"), await open("Other"), await open("Ana")]).toEqual([[3], [3], [], []]);
  expect(await open("Ta", day(3))).toEqual([]);
  await change({ do: "confirm" });
  expect(await open("Ta")).toEqual([]);
  await change({ do: "open-again" });
  expect(await open("Ta")).toEqual([3]);
  // It says which class, so the dashboard links there. The section is only there for whoever has more than one.
  const late = new Date(day(3).getTime() + 4 * 60 * 60 * 1000);
  expect(await unconfirmedIn(db, await viewer("Ta"), late)).toEqual([{ id: classes["friday 3"], week: 3, section: null, count: 0 }]);
  expect(await unconfirmedIn(db, await viewer("Teacher"), late)).toEqual([{ id: classes["friday 3"], week: 3, section: "friday", count: 0 }]);
});

it("tells only whoever teaches the class about speaking", async () => {
  await markAll();
  await change({ do: "took-part", userId: ids.Bo!, tookPart: true });
  await change({ do: "exception", userId: ids.Ana!, kind: "SPEAKING", off: false, untilWeek: null });
  expect((await loadClass(db, await viewer("Ta"), classes["friday 3"]!, now))!.people.find(({ userId }) => userId === ids.Ana)).toMatchObject({ quiet: true });
  await change({ do: "confirm" });
  const seen = JSON.stringify([await loadOwnClasses(db, ids.Ana!, await placeOf("Ana")), await loadOwnClasses(db, ids.Bo!, await placeOf("Bo")), [...(await loadOutcomes(db, [ids.Ana!, ids.Bo!], await placeOf("Ana")))], await db.auditLog.findMany({ where: { targetId: { in: Object.values(ids) } } })]);
  expect(seen).not.toMatch(/tookPart|quiet|SPEAKING/i);
});

it("lets a fellow ask afterwards, and a yes counts at once", async () => {
  await markAll();
  await change({ do: "mark", userId: ids.Bo!, state: "ABSENT" });
  await change({ do: "excuse", userId: ids.Bo!, excused: false });
  const ask = async (name: string, reason: string | null) => askAboutClass(db, { userId: ids[name]!, place: await placeOf(name) }, classes["friday 3"]!, reason, now);
  expect(await ask("Bo", "I was at the doctor")).toBe("missing");
  await change({ do: "confirm" });
  expect(await ask("Ana", "Nothing to ask about")).toBe("settled");
  expect(await ask("Dee", "Not my class")).toBe("missing");
  expect(await ask("Bo", "I was at the doctor")).toBe("asked");
  expect([await asked("Ta"), await asked("Teacher"), await asked("Other"), await asked("Ana")]).toEqual([1, 1, 0, 0]);
  const teacher = await viewer("Teacher");
  expect((await listClasses(db, { id: sections.friday!, name: "friday", slug: "friday", ...(await placeOf("Bo")) }, teacher)).find(({ week }) => week === 3)).toMatchObject({ asked: 1, confirmed: true, unmarked: 0 });

  expect(await ask("Bo", null)).toBe("taken-back");
  expect((await markOf("Bo")).ask).toBeNull();
  await ask("Bo", "I was at the doctor");
  const at = (await markOf("Bo")).ask!.at;
  expect(await change({ do: "answer", userId: ids.Bo!, approve: true, askedAt: day(1).toISOString() })).toMatchObject({ ok: false, status: 409 });
  expect(await change({ do: "answer", userId: ids.Bo!, approve: true, askedAt: at }, { by: "Teacher" })).toMatchObject({ ok: true });
  expect((await loadOutcomes(db, [ids.Bo!], await placeOf("Bo"))).get(ids.Bo!)).toEqual([{ week: 3, outcome: "excused" }]);
  // What they wrote goes away with a yes.
  expect((await markOf("Bo")).ask).toMatchObject({ status: "APPROVED", reason: "" });
});

it("notes who answered a request by picking the same thing again", async () => {
  await markAll();
  await change({ do: "mark", userId: ids.Bo!, state: "ABSENT" });
  await change({ do: "excuse", userId: ids.Bo!, excused: false });
  await change({ do: "confirm" });
  const count = () => db.auditLog.count({ where: { targetId: ids.Bo!, action: "attendance.unexcused" } });
  await change({ do: "excuse", userId: ids.Bo!, excused: false });
  expect(await count()).toBe(0);
  expect(await askAboutClass(db, { userId: ids.Bo!, place: await placeOf("Bo") }, classes["friday 3"]!, "I was at the doctor", now)).toBe("asked");
  expect(await change({ do: "excuse", userId: ids.Bo!, excused: false })).toMatchObject({ ok: true });
  expect((await markOf("Bo")).ask).toMatchObject({ status: "DECLINED" });
  expect(await count()).toBe(1);
});

it("closes a request that no longer counts once the class is confirmed again", async () => {
  await markAll();
  for (const name of ["Ana", "Bo", "Cy"]) {
    await change({ do: "mark", userId: ids[name]!, state: "ABSENT" });
    await change({ do: "excuse", userId: ids[name]!, excused: name === "Cy", reason: "A private reason" });
  }
  await change({ do: "confirm" });
  const ask = async (name: string, reason: string | null) => askAboutClass(db, { userId: ids[name]!, place: await placeOf(name) }, classes["friday 3"]!, reason, now);
  for (const name of ["Ana", "Bo"]) expect(await ask(name, "I was there, at the back")).toBe("asked");
  const at = (await markOf("Bo")).ask!.at;
  await change({ do: "open-again" });
  // They can take it back while someone changes the marks, and can't ask then.
  expect([await ask("Ana", null), await ask("Ana", "Once more")]).toEqual(["taken-back", "missing"]);
  for (const name of ["Bo", "Cy"]) await change({ do: "mark", userId: ids[name]!, state: "HERE" });
  expect(await change({ do: "answer", userId: ids.Bo!, approve: true, askedAt: at })).toMatchObject({ ok: false, status: 409 });
  await change({ do: "confirm" });
  for (const name of ["Bo", "Cy"]) expect(await markOf(name)).toMatchObject({ state: "HERE", excused: null, reason: "", cameraExcused: null, ask: null });
  expect(await db.attendanceMark.findMany({ where: { userId: { in: [ids.Bo!, ids.Cy!] } }, select: { askReason: true, askedAt: true } })).toEqual([{ askReason: "", askedAt: null }, { askReason: "", askedAt: null }]);
  expect(await change({ do: "answer", userId: ids.Bo!, approve: true, askedAt: at })).toMatchObject({ ok: false, status: 409 });
  expect(await db.auditLog.count({ where: { targetId: ids.Bo!, action: { startsWith: "attendance." } } })).toBe(0);
  expect(await asked("Ta")).toBe(0);
});

it("only decides about a camera that was off in this class", async () => {
  await markAll();
  await change({ do: "camera", userId: ids.Bo!, off: true });
  await change({ do: "mark", userId: ids.Bo!, state: "ABSENT" });
  await change({ do: "excuse", userId: ids.Bo!, excused: false });
  await change({ do: "confirm" });
  await askAboutClass(db, { userId: ids.Bo!, place: await placeOf("Bo") }, classes["friday 3"]!, "I was at the doctor", now);
  // From a page that was opened before they were marked absent. It comes with the class as it is now.
  expect(await change({ do: "camera-excuse", userId: ids.Bo!, excused: true })).toMatchObject({ ok: false, status: 409, sheet: { confirmed: {} } });
  expect(await markOf("Bo")).toMatchObject({ excused: false, cameraExcused: null, ask: { status: "ASKED", reason: "I was at the doctor" } });
  await change({ do: "open-again" });
  await change({ do: "mark", userId: ids.Bo!, state: "HERE" });
  // The other way around: an answer about an absence, for someone who was here.
  expect(await change({ do: "excuse", userId: ids.Bo!, excused: true })).toMatchObject({ ok: false, status: 409 });
  expect((await markOf("Bo")).ask).toMatchObject({ status: "ASKED", reason: "I was at the doctor" });
  await change({ do: "in-person", inPerson: true });
  expect(await change({ do: "camera-excuse", userId: ids.Bo!, excused: true })).toMatchObject({ ok: false, status: 409 });
});

it("answers a request only once", async () => {
  await markAll();
  await change({ do: "mark", userId: ids.Bo!, state: "ABSENT" });
  await change({ do: "excuse", userId: ids.Bo!, excused: false });
  await change({ do: "confirm" });
  await askAboutClass(db, { userId: ids.Bo!, place: await placeOf("Bo") }, classes["friday 3"]!, "A reason", now);
  const at = (await markOf("Bo")).ask!.at;
  expect(await change({ do: "answer", userId: ids.Bo!, approve: false, askedAt: at })).toMatchObject({ ok: true });
  expect(await change({ do: "answer", userId: ids.Bo!, approve: true, askedAt: at }, { by: "Teacher" })).toMatchObject({ ok: false, status: 409 });
  // Excused by hand after all, so what they wrote goes away too.
  await change({ do: "excuse", userId: ids.Bo!, excused: true });
  expect((await markOf("Bo")).ask).toMatchObject({ status: "APPROVED", reason: "" });
});

it("goes on for a fellow who changes sections", async () => {
  const move = (section: string) => db.sectionMember.updateMany({ where: { userId: ids.Bo! }, data: { sectionId: sections[section]! } });
  const outcomes = async () => (await loadOutcomes(db, [ids.Bo!], await placeOf("Bo"))).get(ids.Bo!) ?? [];
  const seen = async () => (await loadOwnClasses(db, ids.Bo!, await placeOf("Bo"))).flatMap(({ week, outcome }) => (outcome ? [{ week, outcome }] : []));
  try {
    for (const week of [2, 3]) {
      for (const name of ["Ana", "Cy"]) await change({ do: "mark", userId: ids[name]!, state: "HERE" }, { week });
      await change({ do: "mark", userId: ids.Bo!, state: "ABSENT" }, { week });
    }
    // Someone picked for Week 3 before they moved, and nobody did for Week 2.
    await change({ do: "excuse", userId: ids.Bo!, excused: false });
    await move("tuesday");
    for (const week of [2, 3]) expect(await change({ do: "confirm" }, { week })).toMatchObject({ ok: true });
    expect(await outcomes()).toEqual([{ week: 3, outcome: "unexcused" }]);
    expect(await seen()).toEqual(await outcomes());

    const place = await placeOf("Bo");
    expect(await askAboutClass(db, { userId: ids.Bo!, place }, classes["friday 2"]!, "Nothing to ask about", now)).toBe("settled");
    expect(await askAboutClass(db, { userId: ids.Bo!, place }, classes["friday 3"]!, "I was at the doctor", now)).toBe("asked");
    expect([await asked("Ta"), await asked("Teacher"), await asked("Other")]).toEqual([1, 1, 0]);
    expect((await listClasses(db, { id: sections.friday!, name: "friday", slug: "friday", ...place }, await viewer("Ta"))).find(({ week }) => week === 3)).toMatchObject({ asked: 1 });
    const sheet = (await loadClass(db, await viewer("Ta"), classes["friday 3"]!, now))!;
    expect(sheet.people.map(({ userId }) => userId)).not.toContain(ids.Bo);
    expect(sheet.moved).toMatchObject([{ userId: ids.Bo, mark: { ask: { status: "ASKED", reason: "I was at the doctor" } } }]);
    // Only the answer: their mark in this class stays as it is.
    expect(await change({ do: "excuse", userId: ids.Bo!, excused: true })).toMatchObject({ ok: false, status: 409 });

    // Week 3 in their new section counts over the one before they moved, on both pages.
    await change({ do: "mark", userId: ids.Bo!, state: "LATE" }, { by: "Other", section: "tuesday" });
    expect(await change({ do: "confirm" }, { by: "Other", section: "tuesday" })).toMatchObject({ ok: true });
    expect(await outcomes()).toEqual([{ week: 3, outcome: "late" }]);
    expect(await seen()).toEqual(await outcomes());

    // From a page that was opened before: the class of the new section is the one that counts.
    expect(await askAboutClass(db, { userId: ids.Bo!, place }, classes["friday 3"]!, "Once more", now)).toBe("settled");
    expect(await change({ do: "answer", userId: ids.Bo!, approve: true, askedAt: sheet.moved[0]!.mark.ask!.at })).toMatchObject({ ok: true, sheet: { moved: [] } });
    expect(await asked("Ta")).toBe(0);
  } finally {
    await move("friday");
  }
});

it("saves what the meeting says, and never over what someone tapped", async () => {
  const meeting = (people: Extract<ClassChange, { do: "meeting" }>["people"], more = {}) => change({ do: "meeting", people }, more);
  await change({ do: "mark", userId: ids.Bo!, state: "ABSENT" });
  const { Ana, Bo, Cy, Dee } = ids as Record<string, string>;
  expect(await meeting([{ userId: Ana!, state: "LATE", cameraOff: true, cameraShare: 40, tookPart: true }, { userId: Bo!, state: "HERE", cameraShare: 90 }, { userId: Dee!, state: "HERE" }])).toMatchObject({ ok: true });
  expect(await markOf("Ana")).toMatchObject({ state: "LATE", stateBy: "MEETING", cameraOff: true, cameraExcused: null, cameraShare: 40, tookPart: true });
  expect(await markOf("Bo")).toMatchObject({ state: "ABSENT", stateBy: "HAND", cameraShare: null });
  expect(await db.attendanceMark.count({ where: { userId: Dee! } })).toBe(0);
  // An absence and a camera still need someone to pick.
  await change({ do: "mark", userId: Cy!, state: "HERE" });
  expect(await change({ do: "confirm" })).toMatchObject({ ok: false, message: "1 absence needs Excused or Unexcused and 1 camera needs Excused or Unexcused." });

  // Picking one says nothing about the camera itself. Once it was on for long enough, the mark goes, and the pick with it.
  await change({ do: "camera-excuse", userId: Ana!, excused: false });
  await change({ do: "took-part", userId: Ana!, tookPart: false });
  await meeting([{ userId: Ana!, state: "HERE", cameraOff: false, cameraShare: 80, tookPart: true }]);
  expect(await markOf("Ana")).toMatchObject({ state: "LATE", cameraOff: false, cameraExcused: null, cameraShare: 80, tookPart: false });
  // A name that was someone else's.
  await change({ do: "forget-meeting", userId: Ana! });
  expect(await markOf("Ana")).toMatchObject({ state: null, stateBy: null, cameraOff: false, cameraShare: null });
  // A tap on the camera is theirs, and the share goes on.
  await change({ do: "camera", userId: Ana!, off: true });
  await meeting([{ userId: Ana!, state: "HERE", cameraOff: false, cameraShare: 85 }]);
  expect(await markOf("Ana")).toMatchObject({ cameraOff: true, cameraExcused: null, cameraShare: 85 });

  // Whoever's camera can be off: how often it was on isn't kept.
  await meeting([{ userId: Ana!, state: "HERE", cameraShare: 30 }]);
  await change({ do: "exception", userId: Ana!, kind: "CAMERA", off: false, untilWeek: null });
  await meeting([{ userId: Ana!, cameraOff: true, cameraShare: 20 }]);
  expect((await markOf("Ana")).cameraShare).toBeNull();

  // Not before class, not by someone else, and not once it's confirmed.
  expect(await meeting([{ userId: Ana!, state: "HERE" }], { week: 3, at: day(3, -0.5) })).toMatchObject({ ok: false, status: 409 });
  expect(await meeting([{ userId: Ana!, state: "HERE" }], { by: "Other" })).toMatchObject({ ok: false, status: 404 });
  await meeting([{ userId: Cy!, cameraOff: false, cameraShare: 88 }]);
  await change({ do: "excuse", userId: Bo!, excused: true });
  expect(await change({ do: "confirm" })).toMatchObject({ ok: true });
  expect(await meeting([{ userId: Cy!, cameraOff: true, cameraShare: 1 }])).toMatchObject({ ok: true });
  expect(await markOf("Cy")).toMatchObject({ cameraOff: false, cameraShare: 88 });
  // The fellow reads their own once it's confirmed.
  const own = async () => (await loadOwnClasses(db, Cy!, await placeOf("Cy"))).find(({ week }) => week === 3)!.cameraShare;
  expect(await own()).toBe(88);
  await change({ do: "open-again" });
  expect(await own()).toBeNull();
});

it("lets an instructor say when someone is late and a camera counts as off", async () => {
  const section = { id: sections.friday!, name: "friday", slug: "friday", ...(await placeOf("Ana")) };
  const rules = async (name: string) => loadRules(db, await viewer(name), section);
  const save = async (name: string, wanted: { lateAfter: number; cameraShare: number }) => saveRules(db, await viewer(name), section.id, wanted);
  expect(await rules("Ta")).toEqual({ lateAfter: 10, cameraShare: 75, mayChange: false });
  for (const name of ["Ta", "Other", "Data", "Ana"]) expect(await save(name, { lateAfter: 0, cameraShare: 0 }), name).toBe(false);
  expect(await save("Teacher", { lateAfter: 5, cameraShare: 60 })).toBe(true);
  expect(await save("Teacher", { lateAfter: 5, cameraShare: 60 })).toBe(true);
  expect(await rules("Teacher")).toEqual({ lateAfter: 5, cameraShare: 60, mayChange: true });
  expect((await loadClass(db, await viewer("Ta"), classes["friday 3"]!, now))!.rules).toEqual({ lateAfter: 5, cameraShare: 60 });
  expect(await db.auditLog.findMany({ where: { targetId: section.id, action: "attendance.rules_changed" }, select: { metadata: true } })).toMatchObject([{ metadata: { from: { lateAfter: 10, cameraShare: 75 }, to: { lateAfter: 5, cameraShare: 60 } } }]);
  await save("Teacher", { lateAfter: 10, cameraShare: 75 });
});

it.each([
  { from: "a tap", what: (userId: string): ClassChange => ({ do: "mark", userId, state: "HERE" }), ok: false },
  // It's about everyone in the meeting, so it goes on without them.
  { from: "the meeting", what: (userId: string): ClassChange => ({ do: "meeting", people: [{ userId, state: "HERE" }] }), ok: true },
])("gives nobody a mark from $from once their account is being removed", async ({ what, ok }) => {
  const { marked } = await db.$transaction(async (tx) => {
    // What removing an account does, with the change in the middle of it.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${ids.Cy!} FOR UPDATE`;
    const marked = change(what(ids.Cy!));
    await untilItWaits("ORDER BY id FOR SHARE");
    await tx.user.update({ where: { id: ids.Cy! }, data: { status: "CLOSED" } });
    return { marked };
  });
  expect(await marked).toMatchObject({ ok });
  expect(await db.attendanceMark.count({ where: { userId: ids.Cy! } })).toBe(0);
  await db.user.update({ where: { id: ids.Cy! }, data: { status: "ACTIVE" } });
});

it("confirms nothing for a TA whose account is being removed", async () => {
  await markAll();
  const { confirmed } = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${ids.Ta!} FOR UPDATE`;
    const confirmed = change({ do: "confirm" });
    await untilItWaits("ORDER BY id FOR SHARE");
    await tx.user.update({ where: { id: ids.Ta! }, data: { status: "CLOSED" } });
    return { confirmed };
  });
  expect(await confirmed).toMatchObject({ ok: false, status: 404 });
  expect(await db.classSession.findUniqueOrThrow({ where: { id: classes["friday 3"]! }, select: { confirmedAt: true } })).toEqual({ confirmedAt: null });
  await db.user.update({ where: { id: ids.Ta! }, data: { status: "ACTIVE" } });
});

it("keeps a class with marks when a new file leaves it out", async () => {
  await change({ do: "mark", userId: ids.Ana!, state: "HERE" });
  const file = (weeks: { week: number; inPerson?: boolean }[]) => ({ semester: `${COHORT}-spring`, sections: [{ name: "friday", slug: "friday", track: "web-dev" as const, classes: weeks.map((one) => ({ ...one, startsAt: day(one.week).toISOString() })), members: ["Ana", "Bo", "Cy", "Ta"].map((name) => ({ github: login(name), role: name === "Ta" ? ("TA" as const) : ("FELLOW" as const) })) }] });
  const semester = await db.semester.findFirstOrThrow({ where: { cohortId: COHORT, term: "SPRING" }, select: { slug: true } });
  const save = () => saveSections(db, { ...file([{ week: 1 }, { week: 2, inPerson: true }, { week: 4 }]), semester: semester.slug });
  // The first mark of Week 5 is being saved while the file goes in.
  let saving: ReturnType<typeof save> | undefined;
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM class_sessions WHERE id = ${classes["friday 5"]!} FOR UPDATE`;
    saving = save();
    await new Promise((done) => setTimeout(done, 500));
    await tx.attendanceMark.create({ data: { classSessionId: classes["friday 5"]!, userId: ids.Bo!, state: "HERE" } });
  });
  expect(await saving).toMatchObject({ ok: true });
  const weeks = await db.classSession.findMany({ where: { sectionId: sections.friday! }, orderBy: { week: "asc" }, select: { week: true, inPerson: true } });
  expect(weeks.map(({ week }) => week)).toEqual([1, 2, 3, 4, 5]);
  expect(weeks[1]!.inPerson).toBe(true);
});
