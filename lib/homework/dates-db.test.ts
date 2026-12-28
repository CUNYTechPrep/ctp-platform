// Homework that goes out by itself, in each section at its own time, on every way in: a second before and at the
// moment. Against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { readProblemFolders } from "../../scripts/homework/read-folder";
import type { AskRouter } from "../ai/classroom-router";
import { titlesOf } from "../ai/token-use";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { inSemester, teaches, twoSemesters } from "../dev-data/test-cohort";
import { fellowPlace, loadHomeworkViewer, type HomeworkPlace } from "./access";
import { describeDrawing } from "./describe-drawing";
import { saveDraft } from "./drafts";
import { askToBeExcused } from "./excuses";
import { loadHomeworkFeed } from "./feed";
import { loadProblem, loadWeeks } from "./fellow";
import { nextHint } from "./hints";
import { importProblems } from "./import";
import { loadInterview } from "./interviewer";
import { loadOut } from "./out";
import { parseProblems, type ParsedProblem } from "./problem-files";
import { publishVersion } from "./publish";
import { loadVersionPreview } from "./publishing";
import { readLog } from "./read-log";
import { loadSectionGrid } from "./review";
import { dateSchema, loadSchedules, semestersToPlan, setDates, type DateChange } from "./schedule";
import { saveSections, sectionsSchema } from "./sections";
import { turnIn } from "./turn-in";
import { fromNewYorkClock } from "./weeks";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const COHORT = `dates-${RUN}`;

// Week 2 is the Friday before the clocks change and the Tuesday after, so 3 PM is another hour in UTC a week later.
const FRI = ["2093-03-06T20:00:00Z", "2093-03-13T20:00:00Z", "2093-03-20T19:00:00Z"];
const TUE = ["2093-03-03T23:30:00Z", "2093-03-10T23:30:00Z", "2093-03-17T22:30:00Z"];
const IMPORTED = new Date("2093-03-01T12:00:00Z");
const day = (text: string) => new Date(text);
const before = (text: string) => new Date(Date.parse(text) - 1000);

let all: ParsedProblem[] = [];
let cohortId = "";
const people: Record<string, { id: string; place: HomeworkPlace }> = {};
const viewerOf = async (name: string) => loadHomeworkViewer(db, await db.user.findUniqueOrThrow({ where: { email: `${name}-${RUN}@ctp-test.example` } }), IMPORTED);
const itemId = async (slug: string) => (await db.homeworkItem.findFirstOrThrow({ where: { cohortId, slug } })).id;
const newest = async (slug: string) => (await db.homeworkVersion.findFirstOrThrow({ where: { item: { cohortId, slug } }, orderBy: { number: "desc" } })).id;
const sectionId = async (slug: string) => (await db.section.findFirstOrThrow({ where: { cohortId, slug } })).id;
const router: AskRouter = vi.fn(async () => ({ ok: false as const, reason: "unavailable" as const, tokensIn: 0, tokensOut: 0 }));

const saveDatesFile = (friday = FRI, now = IMPORTED) => {
  const classes = (days: string[]) => days.map((startsAt, index) => ({ week: index + 1, startsAt }));
  const fellow = (name: string) => ({ github: `${name}-${RUN}`, role: "FELLOW", interviewPrep: true });
  const sections = [
    { name: "Friday", slug: "friday", classes: classes(friday), members: [fellow("ana"), { github: `ta-${RUN}`, role: "TA" }] },
    { name: "Tuesday", slug: "tuesday", classes: classes(TUE), members: [fellow("cy"), { github: `teacher-${RUN}`, role: "INSTRUCTOR" }] },
  ];
  return saveSections(db, sectionsSchema.parse({ semester: COHORT, sections }), { now });
};
/** An import at that moment. The database writes the date of a version itself, so the test sets it back. */
async function importAt(problems: ParsedProblem[], now: Date) {
  const result = await importProblems(db, problems, now);
  if (result.ok) await db.homeworkVersion.updateMany({ where: { id: { in: result.problems.filter(({ change }) => change !== "unchanged").map(({ versionId }) => versionId) } }, data: { createdAt: now } });
  return result;
}
const set = async (change: Omit<DateChange, "sectionIds">, sections: string[], now: Date, who = "teacher") => setDates(db, await viewerOf(who), { ...change, sectionIds: await Promise.all(sections.map(sectionId)) }, now);
/** Everything that's out for someone in a week. */
const seen = async (name: string, week: number, now: Date) => (await loadWeeks(db, people[name]!.place, people[name]!.id, now)).filter((one) => one.week === week).flatMap(({ items }) => items.map(({ slug }) => slug)).sort();
const problem = (name: string, slug: string, week: number, now: Date) => loadProblem(db, people[name]!.place, people[name]!.id, week, slug, false, now);

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2092-09-01", SPRING: "2093-01-25" }) } })).id;
  expect(await saveDatesFile()).toMatchObject({ ok: true });
  for (const name of ["ana", "cy", "ta", "teacher"]) {
    const user = await db.user.create({ data: { name, role: "FELLOW", email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, githubLogin: `${name}-${RUN}`, ...(name === "ta" ? teaches("TA") : name === "teacher" ? teaches("INSTRUCTOR") : {}) } });
    const place = fellowPlace(await loadHomeworkViewer(db, user, IMPORTED));
    if (place) people[name] = { id: user.id, place };
  }
  const parsed = parseProblems(readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url))).map(({ folder, files }) => ({ folder: folder.replace("spring-2027", COHORT), files })));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  all = parsed.problems.filter(({ week }) => week <= 3);
});
beforeEach(async () => {
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.homeworkItem.updateMany({ where: { cohortId }, data: { opensAfterId: null } });
  await db.homeworkItem.deleteMany({ where: { cohortId } });
  await db.homeworkDate.deleteMany({ where: { section: { cohortId } } });
  expect(await saveDatesFile()).toMatchObject({ ok: true });
  expect(await importAt(all, IMPORTED)).toMatchObject({ ok: true });
});
afterAll(async () => {
  const targets = [...(await db.homeworkItem.findMany({ where: { cohortId }, select: { id: true } })), ...(await db.section.findMany({ where: { cohortId }, select: { id: true } }))].map(({ id }) => id);
  await db.auditLog.deleteMany({ where: { targetId: { in: targets } } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.homeworkItem.updateMany({ where: { cohortId }, data: { opensAfterId: null } });
  await db.homeworkItem.deleteMany({ where: { cohortId } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await prisma.$disconnect();
});

const chat = () => all.find(({ interview, week }) => interview && week === 1)!;
const drawn = () => all.find(({ diagrams }) => diagrams !== "NONE")!;
const entry = () => all.find(({ kind }) => kind === "ENTRY")!;

describe("homework that nobody pressed anything for", () => {
  it("comes out in each section when its own class starts, and not a second before", async () => {
    const week = (number: number) => all.filter((one) => one.week === number && one.opensAfter === null && !one.quiz).map(({ slug }) => slug).sort();
    for (const [name, days] of [["ana", FRI], ["cy", TUE]] as const) {
      for (const [index, text] of days.entries()) {
        expect(await seen(name, index + 1, before(text))).toEqual([]);
        expect(await seen(name, index + 1, day(text))).toEqual(week(index + 1));
      }
    }
    // The Tuesday section had it for days, and Friday still knows nothing.
    expect(await seen("cy", 1, before(FRI[0]!))).toEqual(week(1));
    expect(JSON.stringify(await loadWeeks(db, people.ana!.place, people.ana!.id, before(FRI[0]!)))).toBe("[]");
  });

  it("is closed on every other way in until then", async () => {
    const early = before(FRI[0]!);
    const { place, id: userId } = people.ana!;
    const who = async (slug: string, now: Date) => ({ place, userId, itemId: await itemId(slug), now });
    const { slug } = chat();
    const input = { openedBy: userId, versionId: await newest(slug), expectedUpdatedAt: null, code: { typescript: "// mine" }, language: "typescript" as const };
    const ways = async (now: Date) => ({
      page: (await problem("ana", slug, 1, now)) !== null,
      hint: (await nextHint(db, { ...(await who(slug, now)), ask: true })) !== null,
      chat: (await loadInterview(db, await who(slug, now), false)) !== null,
      draft: (await saveDraft(db, { ...(await who(slug, now)), input })).ok,
      turnIn: (await turnIn(db, { ...(await who(slug, now)), expectedUpdatedAt: null, versionId: input.versionId, openedBy: userId, lateIsFine: true })).ok,
      excuse: (await askToBeExcused(db, await who(all.find((one) => one.week === 1 && one.slug !== slug && !one.opensAfter)!.slug, now), "Away", now)) === "asked",
      log: (await readLog(db, await who(entry().slug, now), "me: hello", router)).result !== "missing",
      feed: ((await loadHomeworkFeed(db, await viewerOf("ana"), userId, now))?.todo.length ?? 0) > 0,
      grid: (await loadSectionGrid(db, { ...place, id: place.sectionId, name: "Friday", slug: "friday", mayAnswer: true }, null, now)).columns.length > 0,
      title: (await loadOut(db, place, now)).size > 0,
    });
    const closed = await ways(early);
    expect(Object.entries(closed).filter(([, open]) => open)).toEqual([]);
    expect(router).not.toHaveBeenCalled();
    const drawing = await who(drawn().slug, before(FRI[drawn().week - 1]!));
    expect(await describeDrawing(db, drawing, { text: "a table for pets", diagram: { nodes: [], edges: [] }, earlier: [] }, router)).toEqual({ result: "missing" });

    // From that moment all of them work. Turning in what's only just started is about something else.
    const open = await ways(day(FRI[entry().week - 1]!));
    expect(Object.entries(open).filter(([way, works]) => !works && !["turnIn"].includes(way))).toEqual([]);
  });

  it("goes out in the newest version from before its time, and a later one waits", async () => {
    const { slug } = chat();
    const text = async (name: string, now: Date) => (await problem(name, slug, 1, now))?.prompt;
    const changed = (prompt: string) => [{ ...all.find((one) => one.slug === slug)!, prompt }];
    expect(await importAt(changed("The second one"), before(TUE[0]!))).toMatchObject({ ok: true });
    // Tuesday has it. Friday gets what was imported in between.
    expect(await importAt(changed("The third one"), before(FRI[0]!))).toMatchObject({ ok: true });
    expect(await importAt(changed("The fourth one"), new Date(day(FRI[0]!).getTime() + 1000))).toMatchObject({ ok: true });
    const later = day(FRI[2]!);
    expect([await text("cy", later), await text("ana", later)]).toEqual(["The second one", "The third one"]);
    // Out in one section is out: it can't move anymore.
    expect(await importAt([{ ...changed("The fifth one")[0]!, week: 9 }], before(FRI[0]!))).toMatchObject({ ok: false });
    expect(await publishVersion(db, await newest(slug), null, { sectionIds: [await sectionId("friday")], now: later })).toBe("published");
    expect([await text("cy", later), await text("ana", later)]).toEqual(["The second one", "The fourth one"]);
  });

  it("takes hints and the interviewer from the version that's out there", async () => {
    const { slug } = chat();
    const without = { ...all.find((one) => one.slug === slug)!, interview: null, hintsOn: false };
    expect(await importAt([without], day("2093-03-05T12:00:00Z"))).toMatchObject({ ok: true });
    const now = day(FRI[0]!);
    const talk = async (name: string) => loadInterview(db, { place: people[name]!.place, userId: people[name]!.id, itemId: await itemId(slug), now }, false);
    expect([(await talk("cy")) !== null, await talk("ana")]).toEqual([true, null]);
    expect([(await problem("cy", slug, 1, now))?.hintsOn, (await problem("ana", slug, 1, now))?.hintsOn]).toEqual([true, false]);
  });

  it("stays out when its class moves, and what isn't out yet moves with the class", async () => {
    const now = day("2093-03-07T12:00:00Z");
    const out = await seen("ana", 1, now);
    expect(out.length).toBeGreaterThan(0);
    // Friday's first class turns out to be a week later, and the second one too.
    expect(await saveDatesFile(["2093-03-13T20:00:00Z", "2093-03-15T19:00:00Z", FRI[2]!], now)).toMatchObject({ ok: true });
    expect(await seen("ana", 1, now)).toEqual(out);
    expect(await seen("ana", 2, day(FRI[1]!))).toEqual([]);
    expect(await seen("ana", 2, day("2093-03-15T19:00:00Z"))).not.toEqual([]);
  });

  it("keeps a fellow's own work open when they move to a section where it isn't out yet", async () => {
    const { slug } = chat();
    const { id: userId } = people.cy!;
    const now = day(TUE[0]!);
    expect(await saveDraft(db, { place: people.cy!.place, userId, itemId: await itemId(slug), now, input: { openedBy: userId, versionId: await newest(slug), expectedUpdatedAt: null, code: { typescript: "// mine" }, language: "typescript" } })).toMatchObject({ ok: true });
    const moved = people.ana!.place;
    expect((await loadWeeks(db, moved, userId, now)).flatMap(({ items }) => items.map((item) => item.slug))).toEqual([slug]);
    expect((await loadProblem(db, moved, userId, 1, slug, false, now))?.work?.drafts.typescript).toBe("// mine");
    const id = await itemId(slug);
    expect((await titlesOf(db, [id], userId)).get(id)!.title).toBe(all.find((one) => one.slug === slug)!.title);
  });
});

describe("a time that an instructor picks", () => {
  const morning = "2093-03-05T09:00";
  it("counts for a week in one section, and for one item more than that", async () => {
    const { slug } = chat();
    expect(await set({ week: 1, when: { clock: morning } }, ["friday"], IMPORTED)).toEqual({ ok: true });
    expect(await set({ itemId: await itemId(slug), when: "hold" }, ["friday", "tuesday"], IMPORTED)).toEqual({ ok: true });
    const at = fromNewYorkClock(morning)!;
    expect(await seen("ana", 1, new Date(at.getTime() - 1000))).toEqual([]);
    expect(await seen("ana", 1, at)).not.toContain(slug);
    expect((await seen("ana", 1, at)).length).toBeGreaterThan(0);
    expect(await seen("cy", 1, day(TUE[2]!))).not.toContain(slug);
    // Back to the time of its week.
    expect(await set({ itemId: await itemId(slug), when: "usual" }, ["friday"], IMPORTED)).toEqual({ ok: true });
    expect(await seen("ana", 1, at)).toContain(slug);
    expect(await set({ week: 1, when: "usual" }, ["friday"], IMPORTED)).toEqual({ ok: true });
    expect(await seen("ana", 1, at)).toEqual([]);
    const log = await db.auditLog.findMany({ where: { action: "homework.date_set", targetId: await sectionId("friday") }, orderBy: { createdAt: "asc" }, select: { metadata: true } });
    expect(log.map(({ metadata }) => metadata)).toMatchObject([{ week: 1, when: at.toISOString() }, { when: "hold" }, { when: "usual" }, { week: 1, when: "usual" }]);
  });

  it("can change until it has passed, and never takes anything back", async () => {
    const now = day(TUE[0]!);
    expect(await set({ week: 1, when: "hold" }, ["friday", "tuesday"], now)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("out already in Tuesday") });
    // All of them or none.
    expect(await db.homeworkDate.count({ where: { section: { cohortId } } })).toBe(0);
    expect(await set({ week: 1, when: { clock: "2093-03-01T09:00" } }, ["friday"], now)).toMatchObject({ ok: false, status: 422 });
    for (const clock of ["2093-03-08T02:30", "soon", "2095-01-01T09:00"]) expect(await set({ week: 1, when: { clock } }, ["friday"], now)).toMatchObject({ ok: false, status: 422 });
    // One that came late can still get a time, and the ones that are out stay out.
    const late = { ...chat(), slug: "one-more", title: "One more", position: 30 };
    expect(await importAt([late], new Date(now.getTime() + 60_000))).toMatchObject({ ok: true });
    const after = new Date(now.getTime() + 120_000);
    const out = await seen("cy", 1, after);
    expect(out).not.toContain("one-more");
    expect(await set({ week: 1, when: "usual" }, ["tuesday"], after)).toMatchObject({ ok: false, message: expect.stringContaining("has passed") });
    expect(await set({ week: 1, when: { clock: "2093-03-04T09:00" } }, ["tuesday"], after)).toEqual({ ok: true });
    expect(await seen("cy", 1, after)).toEqual(out);
    expect(await seen("cy", 1, fromNewYorkClock("2093-03-04T09:00")!)).toEqual([...out, "one-more"].sort());
  });

  it("is only for an instructor of those sections, and for homework they have", async () => {
    for (const who of ["ta", "ana"]) expect(await set({ week: 1, when: "hold" }, ["friday"], IMPORTED, who)).toMatchObject({ ok: false, status: 404 });
    const teacher = await viewerOf("teacher");
    const friday = await sectionId("friday");
    expect(await setDates(db, teacher, { week: 1, when: "hold", sectionIds: [friday, "another"] }, IMPORTED)).toMatchObject({ status: 404 });
    expect(await setDates(db, teacher, { itemId: "another", when: "hold", sectionIds: [friday] }, IMPORTED)).toMatchObject({ status: 404 });
    for (const wrong of [{ when: "hold" }, { week: 1, itemId: "a", when: "hold" }, { week: 1, when: "now" }, { week: 0, when: "hold" }, { week: 1, when: "hold", sectionIds: [] }]) expect(dateSchema.safeParse({ sectionIds: [friday], ...wrong }).success).toBe(false);
  });
});

describe("publishing by hand", () => {
  it("is for one section or for all, and Part 2 needs Part 1 out in the same one", async () => {
    const second = all.find(({ opensAfter }) => opensAfter)!;
    const friday = [await sectionId("friday")];
    const publish = async (slug: string, sectionIds?: string[]) => publishVersion(db, await newest(slug), null, { sectionIds, now: IMPORTED });
    expect(await publish(second.opensAfter!, friday)).toBe("published");
    expect(await publish(second.opensAfter!, friday)).toBe("already");
    expect(await publish(second.slug)).toBe("opens-after");
    expect(await publish(second.slug, friday)).toBe("published");
    expect(await publish(second.slug, ["another"])).toBe("missing");
    const week = all.find(({ slug }) => slug === second.opensAfter)!.week;
    expect([await seen("ana", week, IMPORTED), await seen("cy", week, IMPORTED)]).toEqual([[second.opensAfter], []]);
    expect((await loadVersionPreview(db, await viewerOf("teacher"), await newest(second.opensAfter!), IMPORTED))?.sections.map(({ name, out }) => [name, out])).toEqual([["Friday", true], ["Tuesday", false]]);
    expect(await publish(second.opensAfter!)).toBe("published");
    expect(await seen("cy", week, IMPORTED)).toEqual([second.opensAfter]);
  });
});

describe("the schedule", () => {
  const load = async (now: Date) => (await loadSchedules(db, await semestersToPlan(db, await viewerOf("teacher"), now), now))[0]!;
  it("has every week and section, with what needs a look", async () => {
    const second = all.find(({ opensAfter }) => opensAfter)!;
    await set({ itemId: await itemId(second.opensAfter!), when: "hold" }, ["friday"], IMPORTED);
    await set({ itemId: await itemId(chat().slug), when: { clock: "2093-03-13T16:00" } }, ["friday"], IMPORTED);
    const schedule = await load(day(TUE[0]!));
    expect(schedule.title).toBe("Spring, web dev");
    expect(schedule.sections.map(({ name }) => name)).toEqual(["Friday", "Tuesday"]);
    expect(schedule.weeks[0]!.cells).toMatchObject([{ state: "date", at: day(FRI[0]!), by: "class", clock: "2093-03-06T15:00", fixed: false }, { state: "out", fixed: true }]);
    const find = (slug: string) => schedule.weeks.flatMap(({ items }) => items).find(({ title }) => title === all.find((one) => one.slug === slug)!.title)!;
    expect(find(second.opensAfter!).cells).toMatchObject([{ state: "held", by: "item", fixed: false }, { state: "out", at: day(TUE[0]!) }]);
    expect(find(second.slug).warnings).toEqual([expect.stringMatching(/^Friday: the part before it isn't out by then/)]);
    expect(find(chat().slug).warnings).toEqual([expect.stringMatching(/^Friday: it goes out after it's due/)]);
  });

  it("says when there's no class yet, and when something came too late", async () => {
    expect(await importAt([{ ...chat(), slug: "far-away", title: "Far away", week: 9, position: 1 }, { ...chat(), slug: "one-more", title: "One more", position: 30 }], day(FRI[1]!))).toMatchObject({ ok: true });
    const { weeks } = await load(day(FRI[1]!));
    const named = (title: string) => weeks.flatMap(({ items }) => items).find((item) => item.title === title)!;
    expect(named("Far away").cells.map((cell) => cell!.state)).toEqual(["none", "none"]);
    expect(named("One more").cells.map((cell) => cell!.state)).toEqual(["late", "late"]);
    expect(named("One more").warnings).toHaveLength(2);
  });

  it("is only for whoever publishes", async () => {
    for (const who of ["ta", "ana"]) expect(await semestersToPlan(db, await viewerOf(who), IMPORTED)).toEqual([]);
  });

  it("has spring while fall is still running, for someone who teaches both", async () => {
    const { semesterId } = inSemester(COHORT, "FALL");
    const { id } = await db.user.findUniqueOrThrow({ where: { email: `teacher-${RUN}@ctp-test.example` } });
    const section = await db.section.create({ data: { cohortId, semesterId, name: "Fall", slug: "fall", members: { create: { userId: id, githubLogin: `teacher-${RUN}`, role: "INSTRUCTOR" } } } });
    const autumn = day("2092-11-01T12:00:00Z");
    const viewer = await loadHomeworkViewer(db, { id, githubLogin: null }, autumn);
    expect((await semestersToPlan(db, viewer, autumn)).map(({ title }) => title)).toEqual(["Fall, web dev", "Spring, web dev"]);
    expect((await semestersToPlan(db, await loadHomeworkViewer(db, { id, githubLogin: null }, IMPORTED), IMPORTED)).map(({ title }) => title)).toEqual(["Spring, web dev"]);
    await db.section.delete({ where: { id: section.id } });
  });
});
