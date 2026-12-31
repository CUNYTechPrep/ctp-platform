// Notes about teams against the local Postgres (DATABASE_URL): who writes them, who reads them, and who never does.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { loadHomeworkViewer } from "../homework/access";
import { KEEP_DAYS, type NoteChange } from "./notes";
import { loadTeamsWeek } from "./week";
import { deleteNote, loadNotesPage, loadNotesSince, loadReader, loadTeamNotes, saveNote, takesNotes, tickFollowUp } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const [COHORT, OLD] = [`notes-${RUN}`, `notes-old-${RUN}`];
const ids: Record<string, string> = {};
let [friday, tuesday, data, owls, boats] = ["", "", "", "", ""];
/** Classes on March 5, 12 and 19. */
const at = (day: number, hour = 20) => new Date(Date.UTC(2094, 2, day, hour));
const NOW = at(12, 21);

const user = async (name: string, more: object) => (ids[name] = (await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, githubLogin: `${name}-${RUN}`.toLowerCase(), ...more } as never })).id);
const reader = async (name: string) => loadReader(db, await loadHomeworkViewer(db, { id: ids[name]!, githubLogin: null }, NOW));

beforeAll(async () => {
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } });
  for (const name of ["Ana", "Bo"]) {
    await user(name, { role: "FELLOW" });
    await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: COHORT, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
  }
  await user("Ta", { role: "MENTOR", ...teaches("TA") });
  await user("Other", { role: "MENTOR", ...teaches("TA") });
  await user("Teacher", { role: "MENTOR", ...teaches("INSTRUCTOR") });
  await user("Data", { role: "MENTOR", ...teaches("INSTRUCTOR", "DATA_SCIENCE") });
  await user("Staff", { role: "STAFF", staffAccess: { create: { staffRoles: ["WEB_DEV"] } } });
  await user("Helper", { role: "STAFF" });
  await user("Partner", { role: "EPL_PARTNER" });
  const section = async (slug: string, track: "WEB_DEV" | "DATA_SCIENCE", members: [string, "TA" | "INSTRUCTOR" | "FELLOW"][]) =>
    (await db.section.create({ data: { ...inSemester(COHORT), track, name: slug, slug, classSessions: { create: [5, 12, 19].map((day, index) => ({ week: index + 3, startsAt: at(day) })) }, members: { create: members.map(([name, role]) => ({ userId: ids[name]!, role, githubLogin: `${name}-${RUN}`.toLowerCase() })) } } })).id;
  friday = await section("friday", "WEB_DEV", [["Ta", "TA"], ["Teacher", "INSTRUCTOR"], ["Ana", "FELLOW"], ["Bo", "FELLOW"]]);
  tuesday = await section("tuesday", "WEB_DEV", [["Other", "TA"]]);
  data = await section("data", "DATA_SCIENCE", [["Data", "INSTRUCTOR"]]);
});
beforeEach(async () => {
  await db.team.deleteMany({ where: { cohortId: COHORT } });
  owls = (await db.team.create({ data: { ...inSemester(COHORT), track: "WEB_DEV", name: "Owls", sectionId: friday, members: { create: [{ userId: ids.Ana!, joinedAt: at(1) }, { userId: ids.Bo!, joinedAt: at(1) }] } } })).id;
  boats = (await db.team.create({ data: { ...inSemester(COHORT), track: "DATA_SCIENCE", name: "Boats", plansHere: false } })).id;
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.cohort.deleteMany({ where: { id: { in: [COHORT, OLD] } } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

const save = async (name: string, more: Partial<NoteChange> = {}, now = NOW) => saveNote(db, await reader(name), { teamId: owls, week: 4, worry: 2, text: `From ${name}`, followUp: "", seen: null, ...more }, now);
const page = async (name: string, asked: { section?: string; week?: number } = {}, now = NOW) => loadNotesPage(db, await reader(name), { section: asked.section ?? null, week: asked.week ?? null }, now);
const team = async (name: string, week?: number) => (await page(name, { section: friday, week }))!.teams[0]!;

it("is for the TAs, instructors and staff of the track, and nobody else", async () => {
  for (const name of ["Ta", "Other", "Teacher", "Staff"]) expect(await save(name), name).toEqual({ ok: true });
  for (const name of ["Data", "Ana", "Helper", "Partner"]) {
    expect(await save(name), name).toMatchObject({ ok: false, status: 404 });
    expect(await page(name, { section: friday }), name).toBeNull();
    expect(await loadTeamNotes(db, await reader(name), owls, NOW), name).toBeNull();
    expect(await loadNotesSince(db, await reader(name), { userId: ids.Bo!, semesterId: inSemester(COHORT).semesterId, since: null }, NOW), name).toEqual([]);
  }
  for (const name of ["Ana", "Helper", "Partner"]) expect(takesNotes(await reader(name)), name).toBe(false);
  expect((await team("Ta")).notes.map(({ by, mine }) => [by, mine]).sort()).toEqual([["Other", false], ["Staff", false], ["Ta", true], ["Teacher", false]]);
});

it("never shows someone the notes about a team they are or were on", async () => {
  await save("Ta");
  const stay = await db.teamMember.create({ data: { teamId: owls, userId: ids.Other!, joinedAt: at(1), leftAt: at(6) } });
  expect((await page("Other", { section: friday }))!.teams).toEqual([]);
  expect(await loadTeamNotes(db, await reader("Other"), owls, NOW)).toBeNull();
  expect(await loadNotesSince(db, await reader("Other"), { userId: ids.Ana!, semesterId: inSemester(COHORT).semesterId, since: null }, NOW)).toEqual([]);
  expect(await save("Other")).toMatchObject({ status: 404 });
  await db.teamMember.delete({ where: { id: stay.id } });
});

it("opens on the last class that started, their own section first", async () => {
  expect(await page("Other")).toMatchObject({ section: { id: tuesday }, week: 4, weeks: [4, 3] });
  expect(await page("Ta", { week: 5 })).toMatchObject({ section: { id: friday }, week: 4 });
  expect(await page("Ta", {}, at(5, 12))).toMatchObject({ week: null });
  expect(await page("Ta", { section: "nothing" })).toBeNull();
  expect(await save("Ta", { week: 5 })).toMatchObject({ status: 409 });
});

it("works on a track without sprints, for a team that plans somewhere else", async () => {
  expect(await save("Data", { teamId: boats, worry: 5 })).toEqual({ ok: true });
  const { teams } = (await page("Data"))!;
  expect(teams).toMatchObject([{ name: "Boats", notes: [{ worry: 5 }], away: null }]);
  expect((await page("Data"))!.section!.id).toBe(data);
});

it("changes only their own note, and not over a version they haven't seen", async () => {
  await save("Ta");
  await save("Teacher", { worry: 4 });
  const mine = (await team("Ta")).notes.find((note) => note.mine)!;
  expect(await save("Ta", { text: "Again" })).toMatchObject({ status: 409 });
  expect(await save("Ta", { text: "Again", worry: 3, seen: mine.at }, at(12, 22))).toEqual({ ok: true });
  const after = (await team("Ta")).notes;
  expect(after.find((note) => note.mine)).toMatchObject({ text: "Again", worry: 3, changed: true });
  expect(after.find((note) => !note.mine)).toMatchObject({ text: "From Teacher", worry: 4 });
  expect(await deleteNote(db, await reader("Teacher"), { id: mine.id, seen: at(12, 22).toISOString() }, NOW)).toMatchObject({ status: 404 });
  expect(await deleteNote(db, await reader("Ta"), { id: mine.id, seen: mine.at }, NOW)).toMatchObject({ status: 409 });
  expect(await deleteNote(db, await reader("Ta"), { id: mine.id, seen: at(12, 22).toISOString() }, NOW)).toEqual({ ok: true });
  // The audit log says that it changed, and none of its words or its number.
  const lines = await db.auditLog.findMany({ where: { actorId: ids.Ta! }, orderBy: { createdAt: "asc" }, select: { action: true, metadata: true } });
  expect(lines.map(({ action }) => action).slice(-2)).toEqual(["team.note_changed", "team.note_deleted"]);
  expect(JSON.stringify(lines)).not.toMatch(/Again|From|worry/);
});

it("waits for the account before it takes the team, so deleting a note and saving a team can't block each other", async () => {
  await save("Ta");
  const mine = (await team("Ta")).notes.find((note) => note.mine)!;
  const ta = await reader("Ta");
  const { deleted } = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${ids.Ta!} FOR UPDATE`;
    const deleted = deleteNote(db, ta, { id: mine.id, seen: mine.at }, NOW);
    await expect.poll(async () => (await db.$queryRaw<{ waits: bigint }[]>`SELECT count(*) AS waits FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%FOR SHARE%'`)[0]!.waits > 0n).toBe(true);
    // Throws when the one above has the team already.
    await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "id" = ${owls} FOR UPDATE NOWAIT`;
    return { deleted };
  });
  expect(await deleted).toEqual({ ok: true });
});

it("brings back what to follow up until someone ticks it off", async () => {
  await save("Ta", { week: 3, followUp: "Do they have the file?" });
  expect((await team("Teacher", 3)).followUps).toEqual([]);
  const [one] = (await team("Teacher")).followUps;
  expect(one).toMatchObject({ followUp: "Do they have the file?", by: "Ta" });
  expect(await tickFollowUp(db, await reader("Data"), { id: one!.id, done: true, seen: one!.at }, NOW)).toMatchObject({ status: 404 });
  expect(await tickFollowUp(db, await reader("Teacher"), { id: one!.id, done: true, seen: one!.at }, NOW)).toEqual({ ok: true });
  expect(await team("Teacher")).toMatchObject({ followUps: [], before: [{ followedUp: true }] });
  await tickFollowUp(db, await reader("Teacher"), { id: one!.id, done: false, seen: one!.at }, NOW);
  expect((await team("Teacher")).followUps).toHaveLength(1);
  // The TA asks something else, while the instructor's page still has the old question.
  await save("Ta", { week: 3, followUp: "Who has the file?", seen: one!.at }, at(12, 22));
  expect(await tickFollowUp(db, await reader("Teacher"), { id: one!.id, done: true, seen: one!.at }, NOW)).toMatchObject({ status: 409 });
  expect((await team("Teacher")).followUps).toMatchObject([{ followUp: "Who has the file?" }]);
});

it("keeps nothing from an account that was removed while its note was on the way", async () => {
  const before = await reader("Ta");
  await db.user.update({ where: { id: ids.Ta! }, data: { status: "CLOSED" } });
  try {
    expect(await saveNote(db, before, { teamId: owls, week: 4, worry: 2, text: "Too late", followUp: "", seen: null }, NOW)).toMatchObject({ status: 404 });
    expect(await db.teamNote.count({ where: { authorId: ids.Ta! } })).toBe(0);
  } finally {
    await db.user.update({ where: { id: ids.Ta! }, data: { status: "ACTIVE" } });
  }
});

it("says who was away only once it's confirmed, and not to another section's TA", async () => {
  const { id } = await db.classSession.findFirstOrThrow({ where: { sectionId: friday, week: 4 }, select: { id: true } });
  await db.attendanceMark.createMany({ data: [{ classSessionId: id, userId: ids.Ana!, state: "ABSENT", excused: true }, { classSessionId: id, userId: ids.Bo!, state: "HERE" }] });
  expect((await team("Ta")).away).toBeNull();
  await db.classSession.update({ where: { id }, data: { confirmedAt: NOW } });
  for (const name of ["Ta", "Teacher", "Staff"]) expect((await team(name)).away, name).toEqual([{ name: "Ana", excused: true }]);
  expect((await team("Other")).away).toBeNull();
});

it("goes next to a fellow's own work since they moved up, for the time they were on the team", async () => {
  await save("Ta", { week: 3 }, at(5, 21));
  await save("Ta", { week: 4 }, at(12, 21));
  const since = async (when: Date | null, userId = ids.Ana!) => (await loadNotesSince(db, await reader("Staff"), { userId, semesterId: inSemester(COHORT).semesterId, since: when }, NOW)).map(({ week, team }) => [week, team]);
  expect(await since(null)).toEqual([[4, "Owls"], [3, "Owls"]]);
  expect(await since(at(6))).toEqual([[4, "Owls"]]);
  await db.teamMember.updateMany({ where: { teamId: owls, userId: ids.Bo! }, data: { leftAt: at(7) } });
  expect(await since(null, ids.Bo!)).toEqual([[3, "Owls"]]);
});

it("deletes the notes of a cohort that's long over with the next one that's saved", async () => {
  const gone = async (days: number) => {
    await db.cohort.create({ data: { name: OLD, ...twoSemesters(OLD), endsOn: new Date(NOW.getTime() - days * 86_400_000) } });
    const { id } = await db.team.create({ data: { ...inSemester(OLD), track: "WEB_DEV", name: "Before", notes: { create: { week: 3, authorId: ids.Ta!, worry: 1, text: "Old", writtenAt: at(1) } } } });
    await save("Teacher", { seen: (await db.teamNote.findFirst({ where: { teamId: owls, authorId: ids.Teacher! } }))?.writtenAt.toISOString() ?? null });
    const left = await db.teamNote.count({ where: { teamId: id } });
    await db.cohort.delete({ where: { id: OLD } });
    return left === 0;
  };
  expect(await gone(KEEP_DAYS - 1)).toBe(false);
  expect(await gone(KEEP_DAYS + 1)).toBe(true);
});

it("puts the notes beside who's doing what, and each part keeps its own check", async () => {
  await save("Ta");
  const week = async (name: string, asked: { section?: string; week?: number } = {}, now = NOW) => loadTeamsWeek(db, await reader(name), { section: asked.section ?? null, week: asked.week ?? null }, now);
  for (const name of ["Ta", "Teacher", "Staff"]) expect(await week(name, { section: friday }), name).toMatchObject({ notes: { teams: [{ name: "Owls", notes: [{ worry: 2 }] }] }, work: { section: friday, teams: [{ name: "Owls" }] } });
  for (const name of ["Data", "Ana", "Helper", "Partner"]) expect(await week(name, { section: friday }), name).toBeNull();
  // The work goes on to the week ahead right after a class, and the notes stay with that class.
  expect(await week("Ta")).toMatchObject({ notes: { week: 4 }, work: { week: 5 } });
  expect(await week("Ta", { week: 3 })).toMatchObject({ notes: { week: 3 }, work: { week: 3 } });
  // A track without sprints here has the notes alone.
  expect(await week("Data")).toMatchObject({ notes: { section: { id: data }, teams: [{ name: "Boats" }] }, work: null });
  // Someone who's on the team reads its work and not its notes.
  await db.teamMember.create({ data: { teamId: owls, userId: ids.Ta!, joinedAt: at(1) } });
  expect(await week("Ta", { section: friday })).toMatchObject({ notes: { teams: [] }, work: { teams: [{ name: "Owls" }] } });
});

it("puts the section's teams under the app that they build, says who builds it in another section, and names the teams that each one helps", async () => {
  const { semesterId, cohortId } = await db.team.findUniqueOrThrow({ where: { id: owls }, select: { semesterId: true, cohortId: true } });
  const other = await db.team.create({ data: { cohortId, semesterId, track: "WEB_DEV", sectionId: tuesday, name: "Foxes" } });
  const link = (name: string, kind: "APP" | "HELP") => db.sharedProject.create({ data: { cohortId, semesterId, kind, name, about: "One map", teams: { create: [owls, other.id].map((teamId) => ({ teamId, app: kind === "APP" ? true : null })) } } });
  const links = async () => {
    const { apps, helps } = (await loadTeamsWeek(db, await reader("Teacher"), { section: friday, week: null }, NOW))!;
    return { apps, helps };
  };
  expect(await links()).toEqual({ apps: [], helps: {} });
  // In two groups it's named once.
  await link("Buddies", "HELP");
  await link("Reviewers", "HELP");
  const helps = { [owls]: ["Foxes"] };
  expect(await links()).toEqual({ apps: [], helps });
  await link("Campus", "APP");
  expect(await links()).toEqual({ apps: [{ name: "Campus", about: "One map", teams: [owls], elsewhere: ["Foxes"], blocked: [] }], helps });
  await db.sharedProject.deleteMany({ where: { semesterId } });
  await db.team.delete({ where: { id: other.id } });
});
