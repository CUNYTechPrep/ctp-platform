// Pitching, voting, the voting list and who reads which of them, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { readProblemFolders } from "../../scripts/homework/read-folder";
import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { fellowPlace, loadHomeworkViewer, reviewSections } from "../homework/access";
import { saveDraft } from "../homework/drafts";
import { loadWeeks } from "../homework/fellow";
import { importProblems } from "../homework/import";
import { parseProblems, type ParsedProblem } from "../homework/problem-files";
import { publishVersion } from "../homework/publish";
import { loadReviewedWork, loadSectionGrid } from "../homework/review";
import { changeList, loadProjects } from "./list";
import { loadPicks } from "./picks";
import { PREP, type ListChange, type Picked, type PitchInput, type VoteInput } from "./rules";
import { lockSection } from "./on-the-list";
import { loadPitchPage, savePitch, saveVote, withdrawPitch } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `pitch-${RUN}`;
const at = (day: number, hour = 20) => new Date(Date.UTC(2095, 1, day, hour));
/** Classes are on February 1, 8 and 15. Friday's pitches close on the 4th and its votes on the 6th. */
const now = at(2);
const FELLOWS = ["Ana", "Bo", "Cy", "Dee"];
const ids: Record<string, string> = {};
const sections: Record<string, string> = {};
const items: Record<string, string> = {};
let problems: ParsedProblem[] = [];

/** Goes on once something waits for a lock with this in its query. */
async function untilItWaits(query: string) {
  for (let tries = 0; tries < 80; tries++) {
    const waiting = await db.$queryRaw<unknown[]>`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE ${`%${query}%`}`;
    if (waiting.length > 0) return;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error(`Nothing waited for a lock with ${query}`);
}
const login = (name: string) => `${name.toLowerCase()}-${RUN}`;
const viewer = (name: string) => loadHomeworkViewer(db, { id: ids[name]!, githubLogin: login(name) }, now);
const who = async (name: string) => ({ place: fellowPlace(await viewer(name))!, userId: ids[name]!, itemId: items["project-pitches"]! });
const page = async (name: string, when = now) => loadPitchPage(db, await who(name), when);
const words = (title: string, more: Partial<PitchInput> = {}): PitchInput => ({ title, problem: "A secret problem", audience: "Everyone", canDo: ["One", "Two", "Three"], solo: false, lookingFor: "Anyone", ...more });
const pitch = async (name: string, title = `${name}'s idea`, when = now) => {
  const { own, vote: voted } = await page(name);
  return savePitch(db, await who(name), { pitch: words(title), expected: own?.updatedAt ?? null, replaces: voted?.updatedAt ?? null }, when);
};
const withdraw = async (name: string, when = now) => withdrawPitch(db, await who(name), (await page(name)).own!.updatedAt, when);
const ballot = (first: Picked, second: Picked | null, more: Partial<VoteInput> = {}): VoteInput => ({ first, second, reason: "A secret reason", teammates: "A secret friend", work: ["AI"], credit: "NO", ...more });
const vote = async (name: string, first: Picked, second: Picked | null, more: Partial<VoteInput> = {}, when = now) => saveVote(db, await who(name), ballot(first, second, more), (await page(name)).vote?.updatedAt ?? null, when);
const change = async (what: ListChange, { by = "Teacher", section = "friday" } = {}) => changeList(db, await viewer(by), sections[section]!, what, now);
const projects = async (name: string, section = "friday") => {
  const looks = await viewer(name);
  const found = (await reviewSections(db, looks)).find(({ id }) => id === sections[section]);
  return found ? loadProjects(db, looks, found, now) : null;
};
const picks = async (section = "friday") => (await loadPicks(db, ids.Teacher!, sections[section]!, now))!;
const picksOf = async (name: string, section = "friday") => (await picks(section)).people.find(({ userId }) => userId === ids[name])?.picks.map((pick) => pick && [pick.title, pick.off]);
const line = async (title: string, section = "friday"): Promise<Picked> => `choice:${(await db.projectChoice.findFirstOrThrow({ where: { sectionId: sections[section]!, title } })).id}`;
const pitchOf = async (name: string): Promise<Picked> => `pitch:${(await page(name)).own!.id}`;
const status = async (name: string) => (await db.submission.findUnique({ where: { itemId_userId: { itemId: items["project-pitches"]!, userId: ids[name]! } }, select: { status: true } }))?.status ?? null;
const everyone = () => ({ in: Object.values(ids) });
const log = () => db.auditLog.findMany({ where: { targetId: { in: [...Object.values(ids), ...Object.values(sections)] } }, orderBy: { createdAt: "asc" }, select: { action: true, metadata: true, scopes: true } });

beforeAll(async () => {
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2094-09-01", SPRING: "2095-01-20" }) } });
  for (const [slug, track] of [["friday", "WEB_DEV"], ["tuesday", "WEB_DEV"], ["data", "DATA_SCIENCE"]] as const) {
    sections[slug] = (await db.section.create({ data: { ...inSemester(COHORT), track, name: slug, slug, classSessions: { create: [1, 8, 15].map((day, index) => ({ week: index + 1, startsAt: at(day) })) } }, select: { id: true } })).id;
  }
  const make = async (name: string, section: string, role: "FELLOW" | "TA" | "INSTRUCTOR" = "FELLOW", track: "WEB_DEV" | "DATA_SCIENCE" = "WEB_DEV") => {
    ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${login(name)}@ctp-test.example`, githubLogin: login(name), emailVerified: true, ...(role === "FELLOW" ? { role } : { ...teaches(role, track), role: "MENTOR" as const }) } })).id;
    if (role === "FELLOW") await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: COHORT, role, ...withTracks(COHORT, { SPRING: track }) } });
    await db.sectionMember.create({ data: { sectionId: sections[section]!, githubLogin: login(name), role, userId: ids[name]! } });
  };
  for (const name of FELLOWS) await make(name, "friday");
  await make("Tim", "tuesday");
  await make("Ta", "friday", "TA");
  await make("Other", "tuesday", "TA");
  await make("Teacher", "tuesday", "INSTRUCTOR");
  await make("Data", "data", "INSTRUCTOR", "DATA_SCIENCE");
  ids.Partner = (await db.user.create({ data: { name: `Partner ${RUN}`, email: `partner-${RUN}@ctp-test.example`, emailVerified: true, role: "EPL_PARTNER" } })).id;

  const parsed = parseProblems(readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url))).map(({ folder, files }) => ({ folder: folder.replace(/^[^/]+/, COHORT), files })));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  problems = parsed.problems.filter(({ slug }) => ["your-idea", "project-pitches"].includes(slug));
  const saved = await importProblems(db, problems);
  if (!saved.ok) throw new Error(saved.errors.join("\n"));
  for (const { versionId } of saved.problems) await publishVersion(db, versionId, null, { now: at(1, 1) });
  for (const { id, slug } of await db.homeworkItem.findMany({ where: { cohortId: COHORT }, select: { id: true, slug: true } })) items[slug] = id;
}, 60_000);

beforeEach(async () => {
  await db.projectVote.deleteMany({ where: { userId: everyone() } });
  await db.projectPitch.deleteMany({ where: { userId: everyone() } });
  await db.submission.deleteMany({ where: { userId: everyone() } });
  await db.projectChoice.deleteMany({ where: { sectionId: { in: Object.values(sections) } } });
  await db.projectDates.deleteMany({ where: { sectionId: { in: Object.values(sections) } } });
  await db.section.updateMany({ where: { cohortId: COHORT }, data: { prepAbout: null } });
  await db.projectDates.create({ data: { itemId: items["project-pitches"]!, sectionId: sections.friday!, pitchesDueAt: at(4), votesDueAt: at(6) } });
  await db.projectChoice.createMany({ data: ["Alpha", "Beta", "Gamma"].map((title, index) => ({ sectionId: sections.friday!, title, position: index + 1 })) });
  for (const name of FELLOWS) {
    await db.sectionMember.updateMany({ where: { userId: ids[name]! }, data: { sectionId: sections.friday! } });
    await db.cohortMembership.updateMany({ where: { userId: ids[name]! }, data: { droppedAt: null } });
  }
  await db.auditLog.deleteMany({ where: { targetId: { in: [...Object.values(ids), ...Object.values(sections)] } } });
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { targetId: { in: [...Object.values(ids), ...Object.values(sections)] } } });
  await db.projectVote.deleteMany({ where: { userId: everyone() } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: everyone() } });
  await db.$disconnect();
});

describe("turning it in", () => {
  it("counts with a pitch or with a vote, and is due when the section's votes close", async () => {
    expect(await pitch("Ana")).toMatchObject({ ok: true, page: { own: { title: "Ana's idea" } } });
    expect(await vote("Bo", await line("Alpha"), await line("Beta"))).toMatchObject({ ok: true, page: { vote: { credit: "NO" } } });
    expect([await status("Ana"), await status("Bo"), await status("Cy")]).toEqual(["SUBMITTED", "SUBMITTED", null]);

    const section = (await reviewSections(db, await viewer("Ta"))).find(({ slug }) => slug === "friday")!;
    const { columns, rows } = await loadSectionGrid(db, section, 1, at(7));
    const column = columns.findIndex(({ slug }) => slug === "project-pitches");
    expect(columns[column]).toMatchObject({ due: at(6), ownDate: true, sheetHeading: "W1 Project pitch or vote" });
    expect(Object.fromEntries(rows.map(({ name, cells }) => [name.split(" ")[0], cells[column]!.progress]))).toMatchObject({ Ana: "turned-in", Bo: "turned-in", Cy: "past-due" });
    const week = (await loadWeeks(db, (await who("Cy")).place, ids.Cy!, now)).find((one) => one.week === 1)!;
    expect(week.items.find(({ slug }) => slug === "project-pitches")).toMatchObject({ closes: { pitches: at(4), votes: at(6) } });
  });

  it("closes pitches first and then votes, on the server", async () => {
    expect(await pitch("Ana", "In time", at(4, 19))).toMatchObject({ ok: true });
    for (const refused of [await pitch("Bo", "Too late", at(4)), await pitch("Ana", "Changed too late", at(5)), await withdraw("Ana", at(5))]) expect(refused).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^Pitches are closed/) });
    expect(await vote("Bo", await pitchOf("Ana"), await line("Beta"), {}, at(5))).toMatchObject({ ok: true });
    expect(await vote("Cy", await pitchOf("Ana"), await line("Beta"), {}, at(6))).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^Votes are closed/), page: { votes: { open: false } } });
    expect((await page("Ana")).own!.title).toBe("In time");
    // An instructor gives everyone another day.
    expect(await change({ do: "dates", pitches: "2095-02-07T17:00", votes: "2095-02-08T17:00" })).toMatchObject({ ok: true });
    expect(await pitch("Bo", "In time now", at(6))).toMatchObject({ ok: true });
  });

  it("closes right away with a date in the past, and whoever turned it in after that is late", async () => {
    await pitch("Ana", "Before", at(1, 21));
    await pitch("Bo", "After", at(2, 10));
    expect(await projects("Teacher")).toMatchObject({ dates: { open: { pitches: true, votes: true } } });
    expect(await change({ do: "dates", pitches: "2095-02-01T18:00", votes: "2095-02-01T19:00" })).toMatchObject({ ok: true, page: { dates: { open: { pitches: false, votes: false } }, pitches: [{ title: "After" }, { title: "Before" }] } });
    const section = (await reviewSections(db, await viewer("Ta"))).find(({ slug }) => slug === "friday")!;
    const { columns, rows } = await loadSectionGrid(db, section, 1, now);
    const column = columns.findIndex(({ slug }) => slug === "project-pitches");
    expect(Object.fromEntries(rows.map(({ name, cells }) => [name.split(" ")[0], cells[column]!.progress]))).toMatchObject({ Ana: "turned-in", Bo: "turned-in-late" });
  });

  it("is open until the next class when nobody set dates", async () => {
    await db.projectDates.deleteMany({ where: { sectionId: sections.friday! } });
    expect(await page("Ana")).toMatchObject({ pitches: { until: at(8).toISOString(), open: true }, votes: { until: at(8).toISOString(), open: true } });
    const items = (await loadWeeks(db, (await who("Ana")).place, ids.Ana!, now)).flatMap((week) => week.items);
    expect(items.find(({ slug }) => slug === "project-pitches")).toMatchObject({ closes: { pitches: at(8), votes: at(8) } });
    expect(items.find(({ slug }) => slug === "your-idea")).not.toHaveProperty("closes");
    expect(await pitch("Ana", "Too late", at(8))).toMatchObject({ ok: false, status: 409 });
  });

  it("can't be saved like other homework", async () => {
    const { place, userId, itemId } = await who("Ana");
    const { id: versionId } = await db.homeworkVersion.findFirstOrThrow({ where: { itemId }, select: { id: true } });
    expect(await saveDraft(db, { place, userId, itemId, now, input: { openedBy: userId, versionId, expectedUpdatedAt: null, body: "Hello" } })).toEqual({ ok: false, reason: "wrong-kind" });
  });

  it("starts a pitch with what they wrote about their idea, and only their own", async () => {
    const { id: versionId } = await db.homeworkVersion.findFirstOrThrow({ where: { itemId: items["your-idea"]! }, select: { id: true } });
    await db.submission.create({ data: { itemId: items["your-idea"]!, userId: ids.Ana!, versionId, body: "Toasters on paper." } });
    expect((await page("Ana")).start).toEqual({ title: "Your idea", body: "Toasters on paper." });
    expect((await page("Bo")).start).toBeNull();
    await pitch("Ana");
    expect((await page("Ana")).start).toBeNull();
  });
});

describe("two saves", () => {
  it("doesn't let an older tab write over a newer one, and takes the same one twice", async () => {
    await pitch("Ana", "First");
    const old = (await page("Ana")).own!.updatedAt;
    await pitch("Ana", "Second");
    expect(await savePitch(db, await who("Ana"), { pitch: words("From the old tab"), expected: old, replaces: null }, now)).toMatchObject({ ok: false, status: 409, page: { own: { title: "Second" } } });
    // Its answer got lost, so it's sent again.
    expect(await savePitch(db, await who("Ana"), { pitch: words("Second"), expected: old, replaces: null }, now)).toMatchObject({ ok: true });
    expect(await withdrawPitch(db, await who("Ana"), old, now)).toMatchObject({ ok: false, status: 409 });

    const both = ballot(await line("Alpha"), await line("Beta"));
    expect(await saveVote(db, await who("Bo"), both, null, now)).toMatchObject({ ok: true });
    expect(await saveVote(db, await who("Bo"), both, null, now)).toMatchObject({ ok: true });
    expect(await saveVote(db, await who("Bo"), { ...both, credit: "YES" }, null, now)).toMatchObject({ ok: false, status: 409 });
  });

  it("goes by the time when it's their turn", async () => {
    let time = at(3);
    const mine = await who("Ana");
    // Someone changes the list, and pitches close while this one waits.
    const { late } = await db.$transaction(async (tx) => {
      await lockSection(tx, sections.friday!);
      const late = savePitch(db, mine, { pitch: words("Waited"), expected: null, replaces: null }, () => time);
      await new Promise((done) => setTimeout(done, 200));
      time = at(4);
      return { late };
    });
    expect(await late).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^Pitches are closed/) });
    expect(await status("Ana")).toBeNull();
  });

  it("saves and shows nothing for someone who left the section, or whose account is gone", async () => {
    await pitch("Bo");
    const mine = await who("Ana");
    const all = async () => [await savePitch(db, mine, { pitch: words("Late"), expected: null, replaces: null }, now), await saveVote(db, mine, ballot(await line("Alpha"), await line("Beta")), null, now), await withdrawPitch(db, mine, now.toISOString(), now)];
    const nothing = { ok: false, status: 404, message: "There's no homework here." };
    await db.sectionMember.updateMany({ where: { userId: ids.Ana! }, data: { sectionId: sections.tuesday! } });
    expect(await all()).toEqual([nothing, nothing, nothing]);
    await db.sectionMember.updateMany({ where: { userId: ids.Ana! }, data: { sectionId: sections.friday! } });
    await db.cohortMembership.updateMany({ where: { userId: ids.Ana! }, data: { droppedAt: now } });
    expect(await all()).toEqual([nothing, nothing, nothing]);
    await db.cohortMembership.updateMany({ where: { userId: ids.Ana! }, data: { droppedAt: null } });
    await db.user.update({ where: { id: ids.Ana! }, data: { status: "CLOSED" } });
    expect(await all()).toEqual([nothing, nothing, nothing]);
    await db.user.update({ where: { id: ids.Ana! }, data: { status: "ACTIVE" } });
    expect([await db.projectPitch.count({ where: { userId: ids.Ana! } }), await db.projectVote.count({ where: { userId: ids.Ana! } }), await status("Ana")]).toEqual([0, 0, null]);
  });

  it("keeps one pitch when two are sent at once", async () => {
    const mine = await who("Ana");
    const results = await Promise.all(["One", "Two"].map((title) => savePitch(db, mine, { pitch: words(title), expected: null, replaces: null }, now)));
    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(await db.projectPitch.count({ where: { userId: ids.Ana! } })).toBe(1);
  });

  it("doesn't delete a choice while someone votes for it", async () => {
    const [first, second, mine] = [await line("Alpha"), await line("Beta"), await who("Bo")];
    const [voted, removed] = await Promise.all([saveVote(db, mine, ballot(first, second), null, now), change({ do: "remove", id: first.slice(7) })]);
    expect([voted.ok, removed.ok].filter(Boolean)).toHaveLength(1);
  });
});

describe("a pitch or a vote, never both", () => {
  const rows = async (name: string) => [await db.projectPitch.count({ where: { userId: ids[name]!, live: true } }), await db.projectVote.count({ where: { userId: ids[name]! } })];
  /** From before this was the rule. */
  const both = async (name: string) => {
    await vote(name, await line("Alpha"), await line("Beta"));
    await db.projectPitch.create({ data: { itemId: items["project-pitches"]!, userId: ids[name]!, ...words(`${name}'s idea`) }, select: { id: true } });
  };

  it("refuses a vote from someone who pitched, until they withdraw", async () => {
    await pitch("Ana");
    expect(await vote("Ana", await line("Alpha"), await line("Beta"))).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^You have a pitch/), page: { own: { title: "Ana's idea" }, vote: null } });
    // Also once pitches are closed and votes aren't.
    expect(await vote("Ana", await line("Alpha"), await line("Beta"), {}, at(5))).toMatchObject({ ok: false, status: 409 });
    expect(await rows("Ana")).toEqual([1, 0]);
    expect(await withdraw("Ana")).toMatchObject({ ok: true, page: { own: null, vote: null } });
    expect(await status("Ana")).toBe("DRAFT");
    expect(await vote("Ana", await line("Alpha"), await line("Beta"))).toMatchObject({ ok: true });
    expect(await status("Ana")).toBe("SUBMITTED");
  });

  it("puts a new pitch in the place of the vote they know of, and stays turned in", async () => {
    await vote("Ana", await line("Alpha"), await line("Beta"));
    const mine = await who("Ana");
    // This tab doesn't know that they voted in another one.
    expect(await savePitch(db, mine, { pitch: words("Mine"), expected: null, replaces: null }, now)).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^You voted in another tab/), page: { own: null, vote: { credit: "NO" } } });
    const old = (await page("Ana")).vote!.updatedAt;
    await vote("Ana", await line("Beta"), await line("Alpha"), {}, at(2, 21));
    expect(await savePitch(db, mine, { pitch: words("Mine"), expected: null, replaces: old }, now)).toMatchObject({ ok: false, status: 409 });
    expect(await rows("Ana")).toEqual([0, 1]);
    expect(await pitch("Ana", "Mine")).toMatchObject({ ok: true, page: { own: { title: "Mine" }, vote: null } });
    expect([await rows("Ana"), await status("Ana")]).toEqual([[1, 0], "SUBMITTED"]);
    expect(await picksOf("Ana")).toEqual([["Mine", null], null]);
  });

  it("keeps the vote when the pitch comes too late", async () => {
    await vote("Ana", await line("Alpha"), await line("Beta"));
    expect(await pitch("Ana", "Too late", at(5))).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^Pitches are closed/) });
    expect(await rows("Ana")).toEqual([0, 1]);
  });

  it("takes one of the two when both are sent at once", async () => {
    const [mine, choices] = [await who("Ana"), ballot(await line("Alpha"), await line("Beta"))];
    const results = await Promise.all([savePitch(db, mine, { pitch: words("Mine"), expected: null, replaces: null }, now), saveVote(db, mine, choices, null, now)]);
    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect((await rows("Ana")).sort()).toEqual([0, 1]);
  });

  it("goes by the pitch of someone who still has both, and drops the vote with their next save", async () => {
    await both("Ana");
    expect(await page("Ana")).toMatchObject({ own: { title: "Ana's idea" }, vote: null });
    expect(await picksOf("Ana")).toEqual([["Ana's idea", null], null]);
    expect((await picks()).people.find(({ userId }) => userId === ids.Ana)).toMatchObject({ pitched: true, vote: null });
    expect((await projects("Teacher"))!.lines.map(({ pickedBy }) => pickedBy)).toEqual([[], [], []]);
    expect(await pitch("Ana", "Changed")).toMatchObject({ ok: true });
    expect(await rows("Ana")).toEqual([1, 0]);
    await both("Bo");
    expect(await withdraw("Bo")).toMatchObject({ ok: true, page: { own: null, vote: null } });
    expect([await rows("Bo"), await status("Bo")]).toEqual([[0, 0], "DRAFT"]);
  });
});

describe("what a vote can be for", () => {
  it("is another fellow's pitch or a line of the list, in their own section", async () => {
    await pitch("Ana");
    await db.projectChoice.create({ data: { sectionId: sections.tuesday!, title: "Elsewhere", position: 1 } });
    const [ana, alpha] = [await pitchOf("Ana"), await line("Alpha")];
    expect(await vote("Bo", ana, null)).toMatchObject({ ok: false, status: 422, field: "second" });
    expect(await vote("Bo", ana, await line("Elsewhere", "tuesday"))).toMatchObject({ ok: false, status: 422, field: "second" });
    expect(await vote("Tim", ana, null)).toMatchObject({ ok: false, status: 422, field: "first" });
    expect(await vote("Bo", ana, alpha)).toMatchObject({ ok: true });
    expect(await picksOf("Bo")).toEqual([["Ana's idea", null], ["Alpha", null]]);
  });

  it("deletes the words of a pitch that's withdrawn", async () => {
    await pitch("Ana");
    expect(await withdraw("Ana")).toMatchObject({ ok: true, page: { own: null } });
    expect(await db.projectPitch.findMany({ where: { userId: ids.Ana! }, select: { live: true, title: true, problem: true, audience: true, canDo: true, lookingFor: true } })).toEqual([{ live: null, title: "", problem: "", audience: "", canDo: [], lookingFor: "" }]);
  });

  it("keeps a vote for a pitch that's withdrawn, and never gives it to the next one", async () => {
    await pitch("Ana");
    await vote("Bo", await pitchOf("Ana"), await line("Alpha"));
    await withdraw("Ana");
    await pitch("Ana", "Something else");
    const bo = await page("Bo");
    expect(bo.others.map(({ id }) => `pitch:${id}`)).not.toContain(bo.vote!.first);
    expect(await status("Bo")).toBe("SUBMITTED");
    expect(await picksOf("Bo")).toEqual([["A pitch that was withdrawn", "withdrawn"], ["Alpha", null]]);
  });

  it("keeps a vote for the pitch of a closed account, without its title or a name", async () => {
    await pitch("Ana");
    await vote("Bo", await pitchOf("Ana"), await line("Alpha"));
    await db.user.update({ where: { id: ids.Ana! }, data: { status: "CLOSED" } });
    try {
      expect(await picksOf("Bo")).toEqual([["A pitch from an account that's gone", "gone"], ["Alpha", null]]);
      expect(JSON.stringify(await picks())).not.toMatch(new RegExp(`Ana's idea|Ana ${RUN}`));
    } finally {
      await db.user.update({ where: { id: ids.Ana! }, data: { status: "ACTIVE" } });
    }
  });

  it("says in the homework list when they have to pick again, while votes are open", async () => {
    const again = async (name: string, when = now) => (await loadWeeks(db, (await who(name)).place, ids[name]!, when)).flatMap(({ items: all }) => all).find(({ slug }) => slug === "project-pitches")?.pickAgain;
    await pitch("Ana");
    await vote("Bo", await line("Alpha"), await pitchOf("Ana"));
    expect([await again("Bo"), await again("Cy")]).toEqual([undefined, undefined]);
    await withdraw("Ana");
    expect(await again("Bo")).toBe(true);
    expect(await again("Bo", at(6))).toBeUndefined();
    // With a pitch of their own there's nothing to pick.
    await pitch("Bo");
    expect(await again("Bo")).toBeUndefined();
  });

  it("says when a pitch changed after they voted for it", async () => {
    await pitch("Ana");
    await vote("Bo", await pitchOf("Ana"), await line("Alpha"));
    expect((await page("Bo")).others).toMatchObject([{ changed: false }]);
    await pitch("Ana", "Changed", at(3));
    expect((await page("Bo")).others).toMatchObject([{ title: "Changed", changed: true }]);
    expect((await page("Cy")).others).toMatchObject([{ title: "Changed", changed: false }]);
  });

  it("follows a fellow who changes sections, and leaves out one who was dropped or is in none", async () => {
    await pitch("Ana");
    await vote("Bo", await pitchOf("Ana"), await line("Alpha"));
    const titles = async (name: string) => (await page(name)).others.map(({ title }) => title);
    await db.sectionMember.updateMany({ where: { userId: ids.Ana! }, data: { sectionId: sections.tuesday! } });
    expect([await titles("Bo"), await titles("Tim")]).toEqual([[], ["Ana's idea"]]);
    expect(await picksOf("Bo")).toEqual([["Ana's idea", "away"], ["Alpha", null]]);
    await db.sectionMember.updateMany({ where: { userId: ids.Ana! }, data: { sectionId: sections.friday! } });
    const drop = (droppedAt: Date | null) => db.cohortMembership.updateMany({ where: { userId: ids.Ana! }, data: { droppedAt } });
    await drop(now);
    expect(await titles("Bo")).toEqual([]);
    expect(fellowPlace(await viewer("Ana"))).toBeNull();
    expect((await picks()).people.map(({ userId }) => userId)).not.toContain(ids.Ana);
    await drop(null);
    expect(await titles("Bo")).toEqual(["Ana's idea"]);
  });
});

describe("who sees what", () => {
  it("shows a fellow the pitches of their section with names, and nothing of anyone's vote", async () => {
    await pitch("Ana");
    await vote("Bo", await pitchOf("Ana"), await line("Alpha"), { credit: "YES" });
    const seen = await page("Cy");
    expect(seen).toMatchObject({ own: null, vote: null, others: [{ title: "Ana's idea", by: `Ana ${RUN}` }], lines: [{ title: "Alpha" }, { title: "Beta" }, { title: "Gamma" }] });
    for (const secret of ["secret reason", "secret friend", "YES", ids.Ana!, ids.Bo!]) expect(JSON.stringify(seen), secret).not.toContain(secret);
    // Whoever only looks has nothing of their own there.
    expect(await loadPitchPage(db, { ...(await who("Bo")), looking: true }, now)).toMatchObject({ own: null, vote: null, start: null });
  });

  it("shows votes only to whoever makes the teams of the track", async () => {
    await pitch("Ana");
    await vote("Bo", await pitchOf("Ana"), await line("Alpha"));
    for (const name of ["Ana", "Bo", "Ta", "Other", "Data", "Partner"]) expect(await loadPicks(db, ids[name]!, sections.friday!, now), name).toBeNull();
    expect(await loadPicks(db, ids.Teacher!, sections.data!, now)).toBeNull();
    expect(await loadPicks(db, ids.Teacher!, "nothing", now)).toBeNull();
    const all = await picks();
    expect(all.people.find(({ userId }) => userId === ids.Bo)).toMatchObject({ vote: { reason: "A secret reason", teammates: "A secret friend" } });
    expect(all.totals).toMatchObject([{ title: "Ana's idea", first: 2, second: 0 }, { title: "Alpha", first: 0, second: 1 }, { title: "Beta", first: 0 }, { title: "Gamma", first: 0 }, { title: PREP.title, first: 0, second: 0 }]);
  });

  it("gives a TA the list and the pitches of their own section, without who picked what", async () => {
    await pitch("Ana");
    await vote("Bo", await pitchOf("Ana"), await line("Alpha"));
    const ta = (await projects("Ta"))!;
    expect(ta).toMatchObject({ mayChange: false, picksHref: null, pitches: [{ title: "Ana's idea" }] });
    expect(ta.lines.map(({ pickedBy }) => pickedBy)).toEqual([null, null, null]);
    for (const name of ["Other", "Data"]) expect(await projects(name), name).toBeNull();
    expect((await projects("Teacher"))!.lines[0]).toMatchObject({ title: "Alpha", pickedBy: [{ name: `Bo ${RUN}`, rank: 2, away: false }] });

    const work = async (name: string, of: string, when = now) => {
      const { id } = await db.submission.findUniqueOrThrow({ where: { itemId_userId: { itemId: items["project-pitches"]!, userId: ids[of]! } }, select: { id: true } });
      return loadReviewedWork(db, await viewer(name), id, when);
    };
    expect(await work("Ta", "Ana")).toMatchObject({ pitch: { title: "Ana's idea" }, picksHref: null });
    const voted = await work("Ta", "Bo");
    expect(voted).toMatchObject({ pitch: null, picksHref: null });
    expect(JSON.stringify(voted)).not.toContain("secret");
    expect(await work("Teacher", "Bo")).toMatchObject({ picksHref: `/teaching/projects/picks/${sections.friday}` });
    // That page closes for them with the cohort, and what fellows turned in doesn't.
    await db.cohort.updateMany({ where: { name: COHORT }, data: { endsOn: new Date("2095-06-15") } });
    expect(await work("Teacher", "Bo", new Date("2095-12-01T12:00:00Z"))).toMatchObject({ kind: "PITCH", picksHref: null });
    await db.cohort.updateMany({ where: { name: COHORT }, data: { endsOn: null } });
    expect(await work("Cy", "Ana")).toBeNull();
  });

  it("puts whoever needs class credit first, and whoever did nothing last", async () => {
    const [alpha, beta] = [await line("Alpha"), await line("Beta")];
    await vote("Ana", alpha, beta, { credit: "NO" });
    await vote("Bo", alpha, beta, { credit: "NOT_SURE" });
    await vote("Dee", alpha, beta, { credit: "YES" });
    expect((await picks()).people.map(({ userId }) => userId)).toEqual(["Dee", "Bo", "Ana", "Cy"].map((name) => ids[name]));
  });

  it("writes in the audit log that a list or a date changed, and nothing anyone wrote", async () => {
    await pitch("Ana");
    await vote("Bo", await pitchOf("Ana"), await line("Alpha"));
    await change({ do: "add", title: "Secret project", about: "Secret words" });
    await change({ do: "dates", pitches: "2095-02-05T17:00", votes: "2095-02-06T17:00" });
    const entries = await log();
    expect(entries.map(({ action }) => action)).toEqual(["project.list_changed", "project.dates_set"]);
    for (const { scopes } of entries) expect(scopes).toEqual(["track:WEB_DEV"]);
    expect(JSON.stringify(entries)).not.toMatch(/secret/i);
  });
});

describe("the voting list", () => {
  const titles = async (section = "friday") => (await projects("Teacher", section))!.lines.map(({ title, hidden }) => (hidden ? `(${title})` : title));
  const lineId = async (title: string) => (await line(title)).slice(7);

  it("is only for an instructor of the track to change", async () => {
    for (const by of ["Ta", "Other", "Data", "Ana"]) for (const what of [{ do: "add", title: "No", about: "" }, { do: "dates", pitches: "2095-02-05T17:00", votes: "2095-02-06T17:00" }] as const) expect(await change(what, { by }), by).toMatchObject({ ok: false, status: 404 });
    expect(await titles()).toEqual(["Alpha", "Beta", "Gamma"]);
    // They were still an instructor when the request came in.
    const before = await viewer("Teacher");
    await db.user.update({ where: { id: ids.Teacher! }, data: { status: "SUSPENDED" } });
    try {
      expect(await changeList(db, before, sections.friday!, { do: "add", title: "No", about: "" }, now)).toEqual({ ok: false, status: 404, message: "There's no such section, or its list isn't yours to change." });
    } finally {
      await db.user.update({ where: { id: ids.Teacher! }, data: { status: "ACTIVE" } });
    }
    expect(await titles()).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("adds, edits, moves, hides and deletes", async () => {
    await change({ do: "add", title: "Delta", about: "New" });
    expect(await change({ do: "add", title: "alpha", about: "" })).toMatchObject({ ok: false, status: 409 });
    const beta = await db.projectChoice.findUniqueOrThrow({ where: { id: await lineId("Beta") } });
    // Moving it doesn't make an open form too old.
    await change({ do: "move", id: beta.id, by: -1 });
    expect(await change({ do: "edit", id: beta.id, title: "Better", about: "", expected: beta.updatedAt.toISOString() })).toMatchObject({ ok: true });
    expect(await change({ do: "edit", id: beta.id, title: "Older", about: "", expected: beta.updatedAt.toISOString() })).toMatchObject({ ok: false, status: 409 });
    const order = await titles();
    await change({ do: "move", id: await lineId("Delta"), by: "top" });
    expect(await titles()).toEqual(["Delta", ...order.slice(0, -1)]);
    await change({ do: "move", id: await lineId("Delta"), by: "top" });
    for (let step = 1; step < order.length; step++) await change({ do: "move", id: await lineId("Delta"), by: 1 });
    expect(await titles()).toEqual(order);
    await change({ do: "hide", id: await lineId("Gamma"), hidden: true });
    await change({ do: "remove", id: await lineId("Alpha") });
    expect(await titles()).toEqual(["Better", "(Gamma)", "Delta"]);
    expect((await page("Ana")).lines.map(({ title }) => title)).toEqual(["Better", "Delta"]);
    // One of another section isn't this list's to change.
    await db.projectChoice.create({ data: { id: `other-${RUN}`, sectionId: sections.tuesday!, title: "Elsewhere", position: 1 } });
    expect(await change({ do: "remove", id: `other-${RUN}` })).toMatchObject({ ok: false, status: 409 });
  });

  it("hides a choice with votes and doesn't delete it", async () => {
    await vote("Bo", await line("Alpha"), await line("Beta"));
    expect(await change({ do: "remove", id: await lineId("Alpha") })).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/Hide it instead/) });
    await change({ do: "hide", id: await lineId("Alpha"), hidden: true });
    expect(await picksOf("Bo")).toEqual([["Alpha", "hidden"], ["Beta", null]]);
    expect(await vote("Cy", await line("Alpha"), await line("Beta"))).toMatchObject({ ok: false, status: 422, field: "first" });
  });

  it("copies the list of another section they teach into an empty one", async () => {
    await change({ do: "hide", id: await lineId("Beta"), hidden: true });
    expect((await projects("Teacher", "tuesday"))!.copyFrom).toEqual([{ id: sections.friday, name: "friday", count: 2 }]);
    expect((await projects("Teacher"))!.copyFrom).toEqual([]);
    const into = { section: "tuesday" };
    for (const from of [sections.data!, sections.tuesday!, "nothing"]) expect(await change({ do: "copy", from }, into)).toMatchObject({ ok: false, status: 404 });
    expect(await change({ do: "copy", from: sections.friday! }, into)).toMatchObject({ ok: true });
    expect(await titles("tuesday")).toEqual(["Alpha", "Gamma"]);
    expect(await change({ do: "copy", from: sections.friday! }, into)).toMatchObject({ ok: false, status: 409 });
    expect((await projects("Data", "data"))!.copyFrom).toEqual([]);
  });

  it("needs two dates in order", async () => {
    for (const [pitches, votes] of [["2095-02-06T17:00", "2095-02-05T17:00"], ["", "2095-02-05T17:00"], ["soon", "later"]]) expect(await change({ do: "dates", pitches: pitches!, votes: votes! })).toMatchObject({ ok: false, status: 422 });
    expect(await change({ do: "dates", pitches: "2095-02-05T17:00", votes: "2095-02-05T17:00" })).toMatchObject({ ok: true, page: { dates: { set: true, clocks: { votes: "2095-02-05T17:00" } } } });
  });
});

describe("interview prep, no project", () => {
  it("is on every list, and an instructor changes only what it says", async () => {
    expect(await page("Tim")).toMatchObject({ lines: [], prepAbout: PREP.about });
    const edit = (about: string, expected: string | null, by = "Teacher") => change({ do: "prep", about, expected }, { by });
    expect(await edit("Mock interviews on Mondays.", null, "Ta")).toMatchObject({ ok: false, status: 404 });
    expect(await edit("Mock interviews on Mondays.", null)).toMatchObject({ ok: true, page: { prep: { about: "Mock interviews on Mondays." } } });
    expect(await edit("From an older tab", null)).toMatchObject({ ok: false, status: 409 });
    expect([(await page("Ana")).prepAbout, (await page("Tim")).prepAbout]).toEqual(["Mock interviews on Mondays.", PREP.about]);
    expect(await edit("", "Mock interviews on Mondays.")).toMatchObject({ ok: true, page: { prep: { about: PREP.about, saved: null } } });
    for (const what of [{ do: "remove", id: "prep" }, { do: "hide", id: "prep", hidden: true }, { do: "add", title: PREP.title, about: "" }] as const) expect(await change(what)).toMatchObject({ ok: false, status: 409 });
    expect(JSON.stringify(await log())).not.toContain("Mondays");
  });

  it("doesn't keep teammates or kinds of work when it's their first choice", async () => {
    expect(await vote("Bo", "prep", await line("Alpha"))).toMatchObject({ ok: true, page: { vote: { first: "prep", teammates: "", work: [], reason: "A secret reason" } } });
    expect(await vote("Cy", await line("Alpha"), "prep", { work: [] })).toMatchObject({ ok: false, status: 422, field: "work" });
    expect(await vote("Cy", await line("Alpha"), "prep")).toMatchObject({ ok: true, page: { vote: { second: "prep", teammates: "A secret friend", work: ["AI"] } } });
    expect(await vote("Dee", "prep", "prep")).toMatchObject({ ok: false, status: 422, field: "second" });
    // With nothing else on the list, one choice is enough.
    expect(await vote("Tim", "prep", null)).toMatchObject({ ok: true });
    expect((await projects("Teacher"))!.prep.pickedBy).toEqual([{ name: `Bo ${RUN}`, rank: 1, away: false }, { name: `Cy ${RUN}`, rank: 2, away: false }]);
    expect((await projects("Ta"))!.prep.pickedBy).toBeNull();
  });

  it("tells whoever makes the teams when someone who picked it needs class credit", async () => {
    await vote("Ana", "prep", await line("Alpha"), { credit: "YES" });
    await vote("Bo", await line("Alpha"), "prep", { credit: "YES" });
    await vote("Cy", "prep", await line("Alpha"), { credit: "NO" });
    await vote("Dee", await line("Alpha"), await line("Beta"), { credit: "YES" });
    const { people } = await picks();
    expect(people.filter((person) => person.creditNeedsProject).map(({ userId }) => userId)).toEqual([ids.Ana, ids.Bo]);
  });

  it("stays picked when they change sections, because every section has it", async () => {
    await vote("Ana", "prep", await line("Alpha"));
    await db.sectionMember.updateMany({ where: { userId: ids.Ana! }, data: { sectionId: sections.tuesday! } });
    expect(await picksOf("Ana", "tuesday")).toEqual([[PREP.title, null], ["Alpha", "away"]]);
    // The old section keeps their vote for its own choice only.
    const friday = (await projects("Teacher"))!;
    expect(friday.lines[0]!.pickedBy).toMatchObject([{ name: `Ana ${RUN}`, away: true }]);
    expect(friday.prep.pickedBy).toEqual([]);
  });
});

describe("importing it", () => {
  const named = (slug: string) => problems.find((problem) => problem.slug === slug)!;

  it("starts only from writing in the same track, and is the only one of its track", async () => {
    const refused = async (problem: ParsedProblem) => {
      const result = await importProblems(db, [problem]);
      return result.ok ? "saved" : result.errors[0];
    };
    for (const startsFrom of ["nowhere", "project-pitches"]) expect(await refused({ ...named("project-pitches"), slug: "again", position: 9, startsFrom })).toMatch(/no WRITING item with that name/);
    // It's out, so what fellows start with stays the same.
    for (const startsFrom of ["nowhere", null]) expect(await refused({ ...named("project-pitches"), startsFrom })).toMatch(/^project-pitches is already out/);
    expect(await refused({ ...named("project-pitches"), slug: "again", position: 9 })).toMatch(/both PITCH items/);
    expect(await db.homeworkItem.findUniqueOrThrow({ where: { id: items["project-pitches"]! }, select: { startsFromId: true } })).toEqual({ startsFromId: items["your-idea"] });
  });

  it("checks what isn't out yet again when only one of the two changes", async () => {
    const idea: ParsedProblem = { ...named("your-idea"), slug: "data-idea", track: "DATA_SCIENCE" };
    const pitches: ParsedProblem = { ...named("project-pitches"), slug: "data-pitches", track: "DATA_SCIENCE", startsFrom: "data-idea" };
    expect(await importProblems(db, [idea, pitches])).toMatchObject({ ok: true });
    expect(await importProblems(db, [{ ...idea, track: "WEB_DEV", position: 9 }])).toEqual({ ok: false, errors: ["data-pitches starts from data-idea, which has to stay WRITING in the same track."] });

    // Dates that were set for the votes go with them, or the writing would be due then.
    const { id } = await db.homeworkItem.findFirstOrThrow({ where: { cohortId: COHORT, slug: "data-pitches" }, select: { id: true } });
    await db.projectDates.create({ data: { itemId: id, sectionId: sections.data!, pitchesDueAt: at(4), votesDueAt: at(6) } });
    expect(await importProblems(db, [{ ...idea, slug: "data-pitches", position: pitches.position }])).toMatchObject({ ok: true });
    expect(await db.homeworkItem.findUniqueOrThrow({ where: { id }, select: { kind: true, startsFromId: true, projectDates: { select: { itemId: true } } } })).toEqual({ kind: "WRITING", startsFromId: null, projectDates: [] });
    // Someone sets dates while an import makes it into writing. The dates wait for the import, and then there's nothing to set them for.
    expect(await importProblems(db, [pitches])).toMatchObject({ ok: true });
    const { set } = await db.$transaction(async (tx) => {
      await tx.homeworkItem.update({ where: { id }, data: { kind: "WRITING" } });
      const set = change({ do: "dates", pitches: "2095-02-05T17:00", votes: "2095-02-06T17:00" }, { by: "Data", section: "data" });
      await untilItWaits('FROM "homework_items" WHERE "id" = $1 FOR NO KEY UPDATE');
      return { set };
    });
    expect(await set).toMatchObject({ ok: false, status: 409 });
    expect(await db.projectDates.count({ where: { itemId: id } })).toBe(0);
    await db.homeworkItem.deleteMany({ where: { cohortId: COHORT, track: "DATA_SCIENCE" } });
  });
});
