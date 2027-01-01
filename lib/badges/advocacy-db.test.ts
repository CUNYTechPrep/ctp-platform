// Who reads a fellow's weekly entries next to their level, and what's in there. Against the local Postgres, with
// fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { readProblemFolders } from "../../scripts/homework/read-folder";
import { loadManager, type Manager } from "../admin/managers";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { loadHomeworkViewer } from "../homework/access";
import { NO_CLAIMS, type Claims } from "../homework/entry";
import { importProblems } from "../homework/import";
import { parseProblems } from "../homework/problem-files";
import { publishVersion } from "../homework/publish";
import { loadReviewedWork } from "../homework/review";
import { saveSections, sectionsSchema } from "../homework/sections";
import type { StaffRole, TrackName } from "../permissions";
import { loadOwnSemesters, loadStandings } from "./advocacy";
import { giveFeedback, giveFeedbackAsReviewer } from "./feedback";
import { listBadgeHolders, loadBadgeHolder } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = createNodeClient(url);
const db = prisma;
const RUN = randomUUID().slice(0, 8);
const COHORT = `advocacy-${RUN}`;
const FRI = ["2093-03-06T20:00:00Z", "2093-03-13T20:00:00Z", "2093-03-20T19:00:00Z"];
/** Weeks 1 and 2 are due. */
const now = new Date("2093-03-21T12:00:00Z");
const ids: Record<string, string> = {};
const staff = (...staffRoles: StaffRole[]): Manager => ({ roles: ["STAFF"], staffRoles, extraPermissions: [], teaches: [] });
const [web, data] = [staff("WEB_DEV"), staff("DATA_SCIENCE")];
const asked = (manager: Manager, filters = {}) => ({ manager, now, filters: { q: RUN, ...filters } });
const open = (name: string, manager = web, filters = {}) => loadBadgeHolder(db, ids[name]!, asked(manager, filters));
const list = async (manager = web, filters = {}) => (await listBadgeHolders(db, asked(manager, filters))).rows.map(({ name }) => name.split(" ")[0]);

/** Goes on once something waits for a lock with this in its query. */
async function untilItWaits(query: string) {
  for (let tries = 0; tries < 80; tries++) {
    const waiting = await db.$queryRaw<unknown[]>`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE ${`%${query}%`}`;
    if (waiting.length > 0) return;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error(`Nothing waited for a lock with ${query}`);
}

const claims = (text: string, people: Claims["kudos"]["people"] = []): Claims => ({ ...NO_CLAIMS, agents: { text, link: "" }, kudos: { noOne: people.length === 0, people } });

beforeAll(async () => {
  const cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2092-09-01", SPRING: "2093-01-25" }) } })).id;
  const make = async (name: string, track: TrackName | null, more = {}) => {
    const user = await db.user.create({ data: { name: `${name} ${RUN}`, email: `${name}-${RUN}@ctp-test.example`, githubLogin: `${name.toLowerCase()}-${RUN}`, emailVerified: true, role: "FELLOW", ...more } });
    ids[name] = user.id;
    if (track) await db.cohortMembership.create({ data: { userId: user.id, cohortId, role: "FELLOW", ...withTracks(COHORT, { SPRING: track }) } });
  };
  await make("Ana", "WEB_DEV");
  await make("Bo", "WEB_DEV");
  await make("Cy", "WEB_DEV");
  await make("Dee", "DATA_SCIENCE");
  await make("Teacher", null, { ...teaches("INSTRUCTOR"), role: "MENTOR" });
  await make("Helper", null, { ...teaches("TA"), role: "MENTOR" });
  const member = (name: string, role = "FELLOW") => ({ github: `${name.toLowerCase()}-${RUN}`, role });
  const classes = FRI.map((startsAt, index) => ({ week: index + 1, startsAt }));
  // Dee is in a web dev section by mistake. Their track decides whose fellow they are.
  const saved = await saveSections(db, sectionsSchema.parse({ semester: COHORT, sections: [
    { name: "Friday", slug: "friday", classes, members: [member("Ana"), member("Bo"), member("Teacher", "INSTRUCTOR"), member("Helper", "TA")] },
    { name: "Tuesday", slug: "tuesday", classes, members: [member("Cy"), member("Dee")] },
  ] }), { now });
  expect(saved).toMatchObject({ ok: true });
  for (const [name, userId] of Object.entries(ids)) await db.sectionMember.updateMany({ where: { githubLogin: `${name.toLowerCase()}-${RUN}` }, data: { userId } });

  const parsed = parseProblems(readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url))).map(({ folder, files }) => ({ folder: folder.replace("spring-2027", COHORT), files })));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  const entries = await importProblems(db, parsed.problems.filter(({ kind }) => kind === "ENTRY"));
  if (!entries.ok) throw new Error(entries.errors.join("\n"));
  for (const { versionId } of entries.problems) await publishVersion(db, versionId, null);
  const items = await db.homeworkItem.findMany({ where: { cohortId }, orderBy: { week: "asc" }, include: { versions: true } });
  expect(items.map(({ week }) => week)).toEqual([1, 2]);

  const write = (name: string, week: number, written: Claims, status: "SUBMITTED" | "DRAFT" = "SUBMITTED") => {
    const item = items[week - 1]!;
    return db.submission.create({ data: { userId: ids[name]!, itemId: item.id, versionId: item.versions[0]!.id, status, claims: written, submittedAt: status === "DRAFT" ? null : new Date(Date.parse(FRI[week]!) - 1000) } });
  };
  const thanks = (who: string) => ({ who, helpedWith: "a test", now: "it passes" });
  await write("Ana", 1, claims("Ana's first"));
  await write("Ana", 2, claims("Ana's draft"), "DRAFT");
  await db.excuseRequest.create({ data: { itemId: items[0]!.id, userId: ids.Bo!, reason: "A private reason", status: "APPROVED" } });
  await write("Bo", 2, claims("Bo's second", [thanks(`Ana ${RUN}`), thanks("Somebody else")]));
  await write("Cy", 1, claims("Cy's first", [thanks("Ana")]));
  await write("Cy", 2, claims("Cy's second", [thanks(`ana  ${RUN} (ana-${RUN})`)]));
  await write("Dee", 1, claims("Dee's first", [thanks(`Ana ${RUN}`)]));
}, 60_000);
afterAll(async () => {
  await db.submission.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

describe("the list", () => {
  it("says how many entries are in, for the fellows of the reader's track", async () => {
    const { rows, sections } = await listBadgeHolders(db, asked(web));
    expect(Object.fromEntries(rows.map(({ name, mine, entries }) => [name.split(" ")[0], { mine, entries }]))).toEqual({
      Ana: { mine: true, entries: { of: 2, turnedIn: 1, missing: 1, excused: 0, section: "Friday", last: 1 } },
      Bo: { mine: true, entries: { of: 1, turnedIn: 1, missing: 0, excused: 1, section: "Friday", last: 2 } },
      Cy: { mine: true, entries: { of: 2, turnedIn: 2, missing: 0, excused: 0, section: "Tuesday", last: 2 } },
      Dee: { mine: false, entries: null },
    });
    expect(sections.map(({ name }) => name)).toEqual(expect.arrayContaining(["Friday", "Tuesday"]));
  });

  it("goes by class, and by who misses one, without telling about another track", async () => {
    const { id } = await db.section.findFirstOrThrow({ where: { cohort: { name: COHORT }, slug: "tuesday" } });
    expect(await list(web, { section: id })).toEqual(["Cy"]);
    expect(await list(web, { missing: true })).toEqual(["Ana"]);
    expect(await list(web, { missing: true, section: id })).toEqual([]);
    expect(await list(data, { missing: true })).toEqual([]);
    expect(await list(data, { section: id })).toEqual([]);
  });

  it("counts nobody who was dropped", async () => {
    const place = { userId_cohortId: { userId: ids.Ana!, cohortId: (await db.cohort.findFirstOrThrow({ where: { name: COHORT } })).id } };
    await db.cohortMembership.update({ where: place, data: { droppedAt: now } });
    try {
      expect(await list(web, { missing: true })).toEqual([]);
    } finally {
      await db.cohortMembership.update({ where: place, data: { droppedAt: null } });
    }
  });
});

describe("a fellow's page", () => {
  it("has what they turned in, never a draft or why they were excused", async () => {
    const ana = (await open("Ana"))!;
    expect(ana.semesters.flatMap(({ entries }) => entries.map(({ week, claims: { agents } }) => [week, agents.text]))).toEqual([[1, "Ana's first"]]);
    expect(ana.weeks.map(({ week, entry, homework }) => [week, entry?.state, homework])).toEqual([[1, "on-time", null], [2, "missing", null]]);
    expect(JSON.stringify([ana, await open("Bo")])).not.toMatch(/draft|private reason/i);
  });

  it("has who named them, from the fellows the reader looks after", async () => {
    const thanks = (await open("Ana"))!.semesters.flatMap((semester) => semester.thanks);
    // Not the one with only a first name, and not Dee's, who is a data science fellow.
    expect(thanks.map(({ from, week, text }) => [from, week, text])).toEqual(expect.arrayContaining([[`Bo ${RUN}`, 2, `Ana ${RUN} helped me with a test, and now it passes.`], [`Cy ${RUN}`, 2, `ana  ${RUN} (ana-${RUN}) helped me with a test, and now it passes.`]]));
    expect(thanks).toHaveLength(2);
  });

  it("isn't there for the staff of another track, or for someone who isn't a fellow", async () => {
    expect(await open("Ana", data)).toBeNull();
    expect(await open("Dee")).toBeNull();
    expect(await open("Teacher")).toBeNull();
    expect(await loadBadgeHolder(db, "nobody", asked(web))).toBeNull();
    // Without a role in either track there's nothing, whatever else they do on staff.
    expect(await open("Ana", staff("ADMIN"))).toBeNull();
  });

  it("isn't there once the account is closed", async () => {
    await db.user.update({ where: { id: ids.Cy! }, data: { status: "CLOSED" } });
    try {
      expect(await open("Cy")).toBeNull();
      expect((await open("Bo"))!.next).toBeNull();
    } finally {
      await db.user.update({ where: { id: ids.Cy! }, data: { status: "ACTIVE" } });
    }
  });

  it("goes on to the next one of the same list", async () => {
    expect(await open("Bo")).toMatchObject({ previous: { id: ids.Ana }, next: { id: ids.Cy } });
    // Dee is after them, and isn't theirs to open.
    expect(await open("Cy")).toMatchObject({ previous: { id: ids.Bo }, next: null });
    // Someone who isn't in the list anymore, like after their entry came in, still has the ones around them.
    expect(await open("Bo", web, { missing: true })).toMatchObject({ previous: { id: ids.Ana }, next: null });
  });

  it("is the same for an instructor who teaches them now, and not for a TA", async () => {
    const teacher = (await loadManager(db, ids.Teacher!, now))!;
    const ana = await loadBadgeHolder(db, ids.Ana!, { ...asked(teacher), taught: true });
    expect(ana?.semesters.flatMap(({ entries, thanks }) => [entries.length, thanks.length])).toEqual([1, 2]);
    expect(await loadBadgeHolder(db, ids.Dee!, { ...asked(teacher), taught: true })).toBeNull();
    expect(await loadManager(db, ids.Helper!, now)).toBeNull();
  });

  it("has feedback on a part, for the fellow too, until they change it", async () => {
    const part = async () => (await open("Ana"))!.semesters[0]!.entries[0]!;
    const { submissionId, feedback: { agents } } = await part();
    const change = { submissionId, part: "agents" as const, says: "accepted" as const, seen: { words: agents.words, at: null, goesFor: 2 as const } };
    const give = (more = {}, actor = "Teacher") => giveFeedback(db, { ...change, actorId: ids[actor]!, ...more }, now);
    // Not from the badges page as a TA, not another fellow and not themselves. For them the entry isn't there.
    for (const actor of ["Helper", "Bo", "Ana"]) expect(await give({}, actor)).toMatchObject({ ok: false, status: 404 });
    // Not a draft, and not one of a track they don't teach.
    for (const who of [{ userId: ids.Ana!, item: { week: 2 } }, { userId: ids.Dee! }]) expect(await give({ submissionId: (await db.submission.findFirstOrThrow({ where: who })).id })).toMatchObject({ ok: false, status: 404 });
    expect(await give({ seen: { words: "other words", at: null, goesFor: 2 } })).toMatchObject({ ok: false, status: 409 });
    expect(await give({ part: "execution", seen: { words: (await part()).feedback.execution.words, at: null, goesFor: 2 } })).toMatchObject({ ok: false, status: 409, message: "There's nothing written in this part." });

    // It's for their next level, whatever the page said, and never another one.
    expect(await give({ seen: { words: agents.words, at: null, goesFor: 4 } })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Their level changed") });
    expect(await give({ note: "Strong" })).toEqual({ ok: true });
    expect((await part()).feedback.agents.feedback).toMatchObject({ accepted: true, level: 2 });
    const own = async () => (await loadOwnSemesters(db, { id: ids.Ana!, publicId: "", dropped: false }, now))[0]!.entries[0]!.feedback.agents.feedback;
    expect(await own()).toMatchObject({ accepted: true, level: 2, note: "Strong", changed: false });
    // Someone who hasn't seen it can't write over it.
    expect(await give({ note: "Weak" })).toMatchObject({ ok: false, status: 409 });

    const row = await db.submission.findUniqueOrThrow({ where: { id: submissionId } });
    await db.submission.update({ where: { id: submissionId }, data: { claims: claims("Something else") } });
    expect(await own()).toMatchObject({ accepted: false, changed: true });
    await db.submission.update({ where: { id: submissionId }, data: { claims: row.claims! } });

    expect(await give({ says: "taken-back", seen: { words: agents.words, at: (await own())!.at, goesFor: 2 } })).toEqual({ ok: true });
    expect(await own()).toBeNull();
    const log = await db.auditLog.findMany({ where: { actorId: ids.Teacher!, action: { startsWith: "evidence." } }, orderBy: { createdAt: "asc" }, select: { action: true, targetId: true, metadata: true, scopes: true } });
    // The staff of the entry's track read it, and not only Admins.
    expect(log).toEqual(["evidence.accepted", "evidence.taken_back"].map((action) => ({ action, targetId: ids.Ana, metadata: { part: "agents", week: 1, track: "WEB_DEV", ...(action === "evidence.accepted" ? { level: "FE2" } : {}) }, scopes: ["track:WEB_DEV"] })));
  });

  it("keeps every answer with what the part said then, for the people who read the feedback", async () => {
    const entry = async () => (await open("Ana"))!.semesters[0]!.entries[0]!;
    const own = async () => (await loadOwnSemesters(db, { id: ids.Ana!, publicId: "", dropped: false }, now))[0]!.entries[0]!;
    const { submissionId, claims: first } = await entry();
    const row = await db.submission.findUniqueOrThrow({ where: { id: submissionId } });
    const say = async (says: "accepted" | "not-yet" | "note" | "taken-back", more = {}) => {
      const { words, feedback } = (await entry()).feedback.agents;
      return giveFeedback(db, { submissionId, part: "agents", says, actorId: ids.Teacher!, seen: { words, at: feedback?.at ?? null, goesFor: 2 }, ...more }, now);
    };
    await db.auditLog.deleteMany({ where: { actorId: ids.Teacher! } });
    const rewrite = (text: string) => db.submission.update({ where: { id: submissionId }, data: { claims: claims(text) } });
    try {
      expect(await say("not-yet")).toMatchObject({ ok: false, status: 409, message: "Say what's missing, so they know what to change." });
      expect(await say("not-yet", { note: "What did you ask?" })).toEqual({ ok: true });
      // The same answer to the same words is one answer, put right.
      expect(await say("not-yet", { note: "What did you ask it?" })).toEqual({ ok: true });
      expect((await own()).rounds!.agents).toHaveLength(1);
      // A note alone would leave it open without saying so.
      expect(await say("note", { note: "Nice." })).toMatchObject({ ok: false, status: 409 });

      await rewrite("I asked for one function.");
      expect((await own()).feedback.agents.feedback).toMatchObject({ accepted: false, notYet: true, changed: true });
      // That answer was about other words, so it isn't there to take back.
      expect(await say("taken-back")).toMatchObject({ ok: false, status: 409 });
      expect(await say("not-yet", { note: "And what came back?" })).toEqual({ ok: true });
      await rewrite("I asked for one function, and it guessed the time zone.");
      expect(await say("accepted")).toEqual({ ok: true });

      // Only the newest one counts, and the old note isn't beside it anymore.
      expect((await own()).feedback.agents.feedback).toMatchObject({ accepted: true, notYet: false, note: "", changed: false });
      const inShort = ({ rounds }: Awaited<ReturnType<typeof own>>) => rounds!.agents.map(({ claim, note, notYet, level }) => [claim?.text, note, notYet, level]);
      const all = [[first.agents.text, "What did you ask it?", true, null], ["I asked for one function.", "And what came back?", true, null], ["I asked for one function, and it guessed the time zone.", "", false, 2]];
      expect(inShort(await own())).toEqual(all);
      expect(inShort(await entry())).toEqual(all);
      const seenBy = async (name: string) => (await loadReviewedWork(db, await loadHomeworkViewer(db, { id: ids[name]!, githubLogin: null }, now), submissionId, now))?.rounds?.agents.length;
      expect([await seenBy("Helper"), await seenBy("Teacher")]).toEqual([3, 3]);
      // Taking the last answer back brings the one before it back: they sent something after "not yet".
      expect(await say("taken-back")).toEqual({ ok: true });
      expect((await own()).feedback.agents.feedback).toMatchObject({ accepted: false, notYet: true, note: "And what came back?", changed: true });
      const log = await db.auditLog.findMany({ where: { actorId: ids.Teacher!, action: { startsWith: "evidence." } }, orderBy: { createdAt: "asc" }, select: { action: true, metadata: true } });
      expect(log.map(({ action }) => action.slice("evidence.".length))).toEqual(["not_yet", "note_changed", "not_yet", "accepted", "taken_back"]);
      // What anyone wrote stays out of it.
      expect(JSON.stringify(log)).not.toMatch(/function|came back/);
    } finally {
      await db.submission.update({ where: { id: submissionId }, data: { claims: row.claims! } });
      await db.evidenceFeedback.deleteMany({ where: { submissionId } });
      await db.auditLog.deleteMany({ where: { actorId: ids.Teacher! } });
    }
  });

  it("gives an accept the next level, keeps it after they move up, and never goes by an older page", async () => {
    const { submissionId, feedback: { agents: { words } } } = (await open("Ana"))!.semesters[0]!.entries[0]!;
    // One from before there were levels has none.
    await db.evidenceFeedback.create({ data: { submissionId, part: "agents", accepted: true, words, at: now } });
    const row = () => db.evidenceFeedback.findFirstOrThrow({ where: { submissionId } });
    const accept = async (goesFor: 2 | 3 | 4, note = "") => giveFeedback(db, { submissionId, part: "agents", says: "accepted", note, seen: { words, at: (await row()).at.toISOString(), goesFor }, actorId: ids.Teacher! }, now);
    const at = (level: number) => db.badge.upsert({ where: { userId_kind: { userId: ids.Ana!, kind: "LEVEL" } }, create: { userId: ids.Ana!, kind: "LEVEL", level, levelAt: now }, update: { level, levelAt: now } });
    const toward = async () => (await open("Ana"))!.toward!.parts.find(({ id }) => id === "agents")!.week;
    try {
      expect((await row()).level).toBeNull();
      expect(await toward()).toBeNull();
      expect(await accept(2)).toEqual({ ok: true });
      expect((await row()).level).toBe(2);
      expect(await toward()).toBe(1);
      await at(2);
      // The page still said FE2.
      expect(await accept(2, "Strong")).toMatchObject({ ok: false, status: 409 });
      // A new note doesn't make it count for the level after that.
      expect(await accept(3, "Strong")).toEqual({ ok: true });
      expect(await row()).toMatchObject({ level: 2, note: "Strong" });
      expect(await toward()).toBeNull();
      // Nothing comes after FE4, so that's what it's for.
      await db.evidenceFeedback.deleteMany({ where: { submissionId } });
      await at(4);
      expect(await giveFeedback(db, { submissionId, part: "agents", says: "accepted", note: "", seen: { words, at: null, goesFor: 4 }, actorId: ids.Teacher! }, now)).toEqual({ ok: true });
      expect((await row()).level).toBe(4);
    } finally {
      await db.badge.deleteMany({ where: { userId: ids.Ana! } });
      await db.evidenceFeedback.deleteMany({ where: { submissionId } });
      await db.auditLog.deleteMany({ where: { actorId: ids.Teacher! } });
    }
  });

  it("counts the same toward the next level as the list, for someone who changed sections or tracks", async () => {
    const reader = staff("WEB_DEV", "DATA_SCIENCE");
    const both = async (at = now) => [(await loadStandings(db, reader, at, true)).of.get(ids.Cy!)!.toward!, (await loadBadgeHolder(db, ids.Cy!, { manager: reader, now: at }))!.toward!];
    const { id: friday } = await db.section.findFirstOrThrow({ where: { cohort: { name: COHORT }, slug: "friday" } });
    const { id: tuesday } = await db.section.findFirstOrThrow({ where: { cohort: { name: COHORT }, slug: "tuesday" } });
    const [first, second] = await db.submission.findMany({ where: { userId: ids.Cy! }, orderBy: { item: { week: "asc" } }, select: { id: true, itemId: true } });
    const { words } = (await open("Cy"))!.semesters[0]!.entries.find(({ week }) => week === 1)!.feedback.agents;
    await db.evidenceFeedback.create({ data: { submissionId: first!.id, part: "agents", accepted: true, level: 2, words, at: now } });
    const accepted = (toward: Awaited<ReturnType<typeof both>>) => toward.map(({ parts }) => parts.flatMap(({ id, week }) => (week === null ? [] : [`${id} ${week}`])));
    try {
      expect(accepted(await both())).toEqual([["agents 1"], ["agents 1"]]);
      // Only the section they were in before has this entry.
      await db.homeworkItem.update({ where: { id: first!.itemId }, data: { sectionId: friday } });
      expect(accepted(await both())).toEqual([["agents 1"], ["agents 1"]]);
      // It's from the track they were on before. Their page still has it to read.
      await db.homeworkItem.update({ where: { id: first!.itemId }, data: { sectionId: null, track: "DATA_SCIENCE" } });
      expect(accepted(await both())).toEqual([[], []]);
      expect((await open("Cy", reader))!.semesters.map(({ entries }) => entries.length)).toEqual([1, 1]);

      // The sprint ends with the classes of the section they're in now, and not with one they were marked in before.
      await db.homeworkItem.update({ where: { id: second!.itemId }, data: { week: 3 } });
      for (const [week, startsAt] of [[4, "2093-03-27T19:00:00Z"], [5, "2093-04-03T19:00:00Z"]] as const) await db.classSession.create({ data: { sectionId: tuesday, week, startsAt } });
      await db.classSession.create({ data: { sectionId: friday, week: 5, startsAt: "2093-04-10T19:00:00Z", confirmedAt: now, marks: { create: { userId: ids.Cy!, state: "HERE" } } } });
      // Nobody read it yet, so that's not a reason to check in with them.
      expect((await both(new Date("2093-04-04T12:00:00Z"))).map(({ without }) => without)).toEqual([[], []]);
      const { claims } = await db.submission.findUniqueOrThrow({ where: { id: second!.id }, select: { claims: true } });
      await db.submission.update({ where: { id: second!.id }, data: { claims: {} } });
      expect((await both(new Date("2093-04-04T12:00:00Z"))).map(({ without }) => without)).toEqual([[[3, 4]], [[3, 4]]]);
      await db.submission.update({ where: { id: second!.id }, data: { claims: claims ?? {} } });
    } finally {
      await db.evidenceFeedback.deleteMany({ where: { submissionId: first!.id } });
      await db.homeworkItem.update({ where: { id: first!.itemId }, data: { sectionId: null, track: "WEB_DEV" } });
      await db.homeworkItem.update({ where: { id: second!.itemId }, data: { week: 2 } });
      await db.classSession.deleteMany({ where: { sectionId: { in: [friday, tuesday] }, week: { gt: 3 } } });
    }
  });

  it("takes feedback from a TA of the fellow's own section, and from no other TA", async () => {
    const entryOf = async (name: string, week = 1) => (await db.submission.findFirstOrThrow({ where: { userId: ids[name]!, item: { week } } })).id;
    const viewer = (name: string) => loadHomeworkViewer(db, { id: ids[name]!, githubLogin: null }, now);
    const seenBy = async (name: string, id: string) => (await loadReviewedWork(db, await viewer(name), id, now))?.feedback;
    const give = async (name: string, submissionId: string, words: string, at: string | null = null, says: "accepted" | "taken-back" = "accepted") => giveFeedbackAsReviewer(db, await viewer(name), { submissionId, part: "agents", says, note: "", seen: { words, at, goesFor: 2 } }, now);

    const ana = await entryOf("Ana");
    const { words } = (await seenBy("Helper", ana))!.agents;
    expect(await give("Helper", ana, "other words")).toMatchObject({ ok: false, status: 409 });
    expect(await give("Helper", ana, words)).toEqual({ ok: true });
    // The fellow and the instructor see it, and either can go on from there.
    expect((await loadOwnSemesters(db, { id: ids.Ana!, publicId: "", dropped: false }, now))[0]!.entries[0]!.feedback.agents.feedback).toMatchObject({ accepted: true });
    const { feedback } = (await seenBy("Teacher", ana))!.agents;
    expect(feedback).toMatchObject({ accepted: true });
    expect(await give("Teacher", ana, words, feedback!.at, "taken-back")).toEqual({ ok: true });

    // Cy is in the other section: the TA reads the entry, and has nothing to answer. Fellows don't either, and a draft isn't ready.
    const cy = await entryOf("Cy");
    expect(await seenBy("Helper", cy)).toBeNull();
    // An accept is for their next level, so a TA sees the level of their own section's fellows, and nobody else's.
    const levelFor = async (name: string, id: string) => (await loadReviewedWork(db, await viewer(name), id, now))?.level;
    expect([await levelFor("Helper", ana), await levelFor("Teacher", ana), await levelFor("Helper", cy), await levelFor("Teacher", cy)]).toEqual([1, 1, null, 1]);
    // Nor what it said at an earlier answer.
    expect((await loadReviewedWork(db, await viewer("Helper"), cy, now))!.rounds).toBeNull();
    const cysWords = (await seenBy("Teacher", cy))!.agents.words;
    expect(await give("Helper", cy, cysWords)).toMatchObject({ ok: false, status: 404 });
    for (const name of ["Ana", "Bo"]) expect(await give(name, ana, words)).toMatchObject({ ok: false, status: 404 });
    expect(await give("Helper", await entryOf("Ana", 2), words)).toMatchObject({ ok: false, status: 404 });
  });

  it.each(["Ana", "Helper"])("keeps no answer that arrives while the account of %s is being removed", async (leaves) => {
    const { id } = await db.submission.findFirstOrThrow({ where: { userId: ids.Ana!, item: { week: 1 } }, select: { id: true } });
    const helper = await loadHomeworkViewer(db, { id: ids.Helper!, githubLogin: null }, now);
    const { words, feedback } = (await loadReviewedWork(db, helper, id, now))!.feedback!.agents;
    const before = await db.evidenceFeedback.count({ where: { submissionId: id } });
    try {
      const { given } = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${ids[leaves]!} FOR UPDATE`;
        const given = giveFeedbackAsReviewer(db, helper, { submissionId: id, part: "agents", says: "not-yet", note: "Show what you asked.", seen: { words, at: feedback?.at ?? null, goesFor: 2 } }, now);
        await untilItWaits("ORDER BY id FOR SHARE");
        await tx.user.update({ where: { id: ids[leaves]! }, data: { status: "CLOSED" } });
        // In an object, because the transaction would wait for a promise on its own.
        return { given };
      });
      expect(await given).toMatchObject({ ok: false, status: 404 });
      expect(await db.evidenceFeedback.count({ where: { submissionId: id } })).toBe(before);
    } finally {
      await db.user.update({ where: { id: ids[leaves]! }, data: { status: "ACTIVE" } });
    }
  });

  it("shows an entry of the semester before without the level, and takes no answer to it", async () => {
    // With an account role besides TA, someone still reads what their old section turned in.
    await db.user.update({ where: { id: ids.Helper! }, data: { role: "FELLOW" } });
    const { id, item } = await db.submission.findFirstOrThrow({ where: { userId: ids.Ana!, item: { week: 1 } }, select: { id: true, item: { select: { semesterId: true, cohortId: true } } } });
    const helper = () => loadHomeworkViewer(db, { id: ids.Helper!, githubLogin: null }, now);
    const read = async () => (await loadReviewedWork(db, await helper(), id, now))!;
    const { words } = (await read()).feedback!.agents;
    const give = async () => giveFeedbackAsReviewer(db, await helper(), { submissionId: id, part: "agents", says: "accepted", note: "", seen: { words, at: null, goesFor: 2 } }, now);
    expect((await read()).level).toBe(1);
    // Their semester was the fall, and the spring has started since.
    await db.semester.deleteMany({ where: { cohortId: item.cohortId, term: "FALL" } });
    await db.semester.update({ where: { id: item.semesterId }, data: { term: "FALL" } });
    const spring = await db.semester.create({ data: { cohortId: item.cohortId, term: "SPRING", slug: `${COHORT}-next`, startsOn: new Date("2093-03-15") } });
    try {
      const work = await read();
      expect(work.feedback!.agents.words).toBe(words);
      expect(work.level).toBeNull();
      expect(await give()).toMatchObject({ ok: false, status: 404 });
    } finally {
      await db.semester.delete({ where: { id: spring.id } });
      await db.semester.update({ where: { id: item.semesterId }, data: { term: "SPRING" } });
      await db.semester.create({ data: { id: inSemester(COHORT, "FALL").semesterId, cohortId: item.cohortId, term: "FALL", slug: `${COHORT}-fall`, startsOn: new Date("2092-09-01") } });
      await db.user.update({ where: { id: ids.Helper! }, data: { role: "MENTOR" } });
    }
  });

  it("gives the fellow only the kudos they were picked for", async () => {
    const [ana, bo, cy] = await Promise.all([ids.Ana!, ids.Bo!, ids.Cy!].map((userId) => db.profile.upsert({ where: { userId }, create: { userId }, update: {}, select: { publicId: true } })));
    const own = async (id: string, publicId: string, dropped = false) => (await loadOwnSemesters(db, { id, publicId, dropped }, now)).flatMap(({ thanks }) => thanks);
    // By name only, so staff see them and Ana doesn't.
    expect(await own(ids.Ana!, ana!.publicId)).toEqual([]);
    expect((await open("Ana"))!.semesters.flatMap(({ thanks }) => thanks.map(({ seen }) => seen))).toEqual([false, false]);

    const row = await db.submission.findFirstOrThrow({ where: { userId: ids.Cy!, item: { week: 1 } } });
    // The name says Bo and the pick says Ana. Someone who changes their name doesn't get what isn't theirs.
    await db.submission.update({ where: { id: row.id }, data: { claims: claims("Cy's first", [{ who: `Bo ${RUN}`, helpedWith: "a loop", now: "it ends", to: ana!.publicId }]) } });
    try {
      expect(await own(ids.Ana!, ana!.publicId)).toMatchObject([{ from: `Cy ${RUN}`, week: 1, seen: true }]);
      expect(await own(ids.Bo!, bo!.publicId)).toEqual([]);
      expect(await own(ids.Cy!, cy!.publicId)).toEqual([]);
      expect(await own(ids.Ana!, ana!.publicId, true)).toEqual([]);
      expect((await open("Bo"))!.semesters.flatMap(({ thanks }) => thanks)).toEqual([]);
      await db.submission.update({ where: { id: row.id }, data: { status: "DRAFT" } });
      expect(await own(ids.Ana!, ana!.publicId)).toEqual([]);
    } finally {
      await db.submission.update({ where: { id: row.id }, data: { status: "SUBMITTED", claims: row.claims! } });
    }
  });
});
