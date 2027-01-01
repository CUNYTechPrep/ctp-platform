// Pitching, voting, the voting list and who reads which of them, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { readProblemFolders } from "../../scripts/homework/read-folder";
import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { loadManager } from "../admin/managers";
import { fellowPlace, loadHomeworkViewer, reviewSections } from "../homework/access";
import { saveDraft } from "../homework/drafts";
import { loadWeeks } from "../homework/fellow";
import { importProblems } from "../homework/import";
import { parseProblems, type ParsedProblem } from "../homework/problem-files";
import { publishVersion } from "../homework/publish";
import { loadReviewedWork, loadSectionGrid } from "../homework/review";
import { changeList, loadProjects } from "./list";
import { loadPicks } from "./picks";
import { freeName, saveSizes, saveTeams, type SaveTeams } from "./save-teams";
import type { ListChange } from "./list-change";
import { PREP, type Picked, type PitchInput, type VoteInput } from "./rules";
import { lockSection, onTheList, picksOf } from "./on-the-list";
import { loadOwnTeams } from "../team-badges/service";
import { loadTeams, saveTeam, teamsOf, type NextStep } from "../teams/service";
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
const words = (title: string, more: Partial<PitchInput> = {}): PitchInput => ({ title, problem: "A secret problem", audience: "Everyone", canDo: ["One", "Two", "Three"], solo: false, lookingFor: "Anyone", credit: "NO", ...more });
const pitch = async (name: string, title = `${name}'s idea`, when = now, more: Partial<PitchInput> = {}) => {
  const { own } = await page(name);
  return savePitch(db, await who(name), words(title, more), own?.updatedAt ?? null, when);
};
const withdraw = async (name: string, when = now) => withdrawPitch(db, await who(name), (await page(name)).own!.updatedAt, when);
/** The rest of the list goes under what a test is about, so a ranking is long enough. */
const ballot = async (name: string, picks: Picked[], more: Partial<VoteInput> = {}): Promise<VoteInput> => ({ picks: [...picks, ...picksOf(await onTheList(db, (await who(name)).place, items["project-pitches"]!)).filter((key) => !picks.includes(key))].slice(0, Math.max(4, picks.length)), reason: "A secret reason", teammates: "A secret friend", work: ["AI"], credit: "NO", ...more });
const vote = async (name: string, picks: Picked[], more: Partial<VoteInput> = {}, when = now) => saveVote(db, await who(name), await ballot(name, picks, more), (await page(name)).vote?.updatedAt ?? null, when);
const change = async (what: ListChange, { by = "Teacher", section = "friday" } = {}) => changeList(db, await viewer(by), sections[section]!, what, now);
const projects = async (name: string, section = "friday") => {
  const looks = await viewer(name);
  const found = (await reviewSections(db, looks)).find(({ id }) => id === sections[section]);
  return found ? loadProjects(db, looks, found, now) : null;
};
const picks = async (section = "friday") => (await loadPicks(db, ids.Teacher!, sections[section]!, now))!;
const rankingOf = async (name: string, section = "friday") => (await picks(section)).people.find(({ userId }) => userId === ids[name])?.picks.map((pick) => pick && [pick.title, pick.off]);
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
  await db.team.deleteMany({ where: { cohortId: COHORT } });
  await db.projectVote.deleteMany({ where: { userId: everyone() } });
  await db.projectPitch.deleteMany({ where: { userId: everyone() } });
  await db.submission.deleteMany({ where: { userId: everyone() } });
  await db.projectChoice.deleteMany({ where: { sectionId: { in: Object.values(sections) } } });
  await db.projectDates.deleteMany({ where: { sectionId: { in: Object.values(sections) } } });
  await db.section.updateMany({ where: { cohortId: COHORT }, data: { prepAbout: null, prepMin: null, prepMax: null } });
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
  await db.team.deleteMany({ where: { cohortId: COHORT } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: everyone() } });
  await db.$disconnect();
});

describe("turning it in", () => {
  it("counts with a pitch for class credit or with a ranking, and is due when the section's rankings close", async () => {
    expect(await pitch("Ana", "Ana's idea", now, { credit: "YES" })).toMatchObject({ ok: true, page: { own: { title: "Ana's idea", credit: "YES" } } });
    await pitch("Dee");
    expect(await vote("Bo", [await line("Alpha"), await line("Beta")])).toMatchObject({ ok: true, page: { vote: { credit: "NO" } } });
    expect([await status("Ana"), await status("Bo"), await status("Cy"), await status("Dee")]).toEqual(["SUBMITTED", "SUBMITTED", null, null]);

    const section = (await reviewSections(db, await viewer("Ta"))).find(({ slug }) => slug === "friday")!;
    const { columns, rows } = await loadSectionGrid(db, section, 1, at(7));
    const column = columns.findIndex(({ slug }) => slug === "project-pitches");
    expect(columns[column]).toMatchObject({ due: at(6), ownDate: true, sheetHeading: "W1 Project ranking" });
    expect(Object.fromEntries(rows.map(({ name, cells }) => [name.split(" ")[0], cells[column]!.progress]))).toMatchObject({ Ana: "turned-in", Bo: "turned-in", Cy: "past-due", Dee: "past-due" });
    const week = (await loadWeeks(db, (await who("Cy")).place, ids.Cy!, now)).find((one) => one.week === 1)!;
    expect(week.items.find(({ slug }) => slug === "project-pitches")).toMatchObject({ closes: { pitches: at(4), votes: at(6) } });
  });

  it("asks whoever pitched to rank too, unless they'd use it for class credit, whichever way they change their answer", async () => {
    const answer = (credit: PitchInput["credit"]) => pitch("Ana", "Ana's idea", now, { credit });
    for (const credit of ["NO", "NOT_SURE"] as const) {
      await answer(credit);
      expect(await status("Ana")).toBeNull();
    }
    await answer("YES");
    expect(await status("Ana")).toBe("SUBMITTED");
    expect(await vote("Ana", [await line("Alpha")])).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^You pitched a project for class credit/) });
    await answer("NO");
    expect(await status("Ana")).toBe("DRAFT");
    expect(await vote("Ana", [await pitchOf("Ana"), await line("Alpha")])).toMatchObject({ ok: true });
    // What they ranked is still there if they change it twice.
    await answer("YES");
    await answer("NO");
    expect(await status("Ana")).toBe("SUBMITTED");
    expect((await page("Ana")).vote?.picks).toHaveLength(4);
  });

  it("closes pitches first and then votes, on the server", async () => {
    expect(await pitch("Ana", "In time", at(4, 19))).toMatchObject({ ok: true });
    for (const refused of [await pitch("Bo", "Too late", at(4)), await pitch("Ana", "Changed too late", at(5)), await withdraw("Ana", at(5))]) expect(refused).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^Pitches are closed/) });
    expect(await vote("Bo", [await pitchOf("Ana"), await line("Beta")], {}, at(5))).toMatchObject({ ok: true });
    expect(await vote("Cy", [await pitchOf("Ana"), await line("Beta")], {}, at(6))).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^Rankings are closed/), page: { votes: { open: false } } });
    expect((await page("Ana")).own!.title).toBe("In time");
    // An instructor gives everyone another day.
    expect(await change({ do: "dates", pitches: "2095-02-07T17:00", votes: "2095-02-08T17:00" })).toMatchObject({ ok: true });
    expect(await pitch("Bo", "In time now", at(6))).toMatchObject({ ok: true });
  });

  it("closes right away with a date in the past, and whoever turned it in after that is late", async () => {
    await pitch("Ana", "Before", at(1, 21), { credit: "YES" });
    await pitch("Bo", "After", at(2, 10), { credit: "YES" });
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
    expect(await savePitch(db, await who("Ana"), words("From the old tab"), old, now)).toMatchObject({ ok: false, status: 409, page: { own: { title: "Second" } } });
    // Its answer got lost, so it's sent again.
    expect(await savePitch(db, await who("Ana"), words("Second"), old, now)).toMatchObject({ ok: true });
    expect(await withdrawPitch(db, await who("Ana"), old, now)).toMatchObject({ ok: false, status: 409 });

    const both = await ballot("Ana", [await line("Alpha")]);
    expect(await saveVote(db, await who("Ana"), both, null, now)).toMatchObject({ ok: true });
    expect(await saveVote(db, await who("Ana"), both, null, now)).toMatchObject({ ok: true });
    expect(await saveVote(db, await who("Ana"), { ...both, credit: "YES" }, null, now)).toMatchObject({ ok: false, status: 409 });
  });

  it("goes by the time when it's their turn", async () => {
    let time = at(3);
    const mine = await who("Ana");
    // Someone changes the list, and pitches close while this one waits.
    const { late } = await db.$transaction(async (tx) => {
      await lockSection(tx, sections.friday!);
      const late = savePitch(db, mine, words("Waited"), null, () => time);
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
    const anything = await ballot("Ana", [await line("Alpha")]);
    const all = async () => [await savePitch(db, mine, words("Late"), null, now), await saveVote(db, mine, anything, null, now), await withdrawPitch(db, mine, now.toISOString(), now)];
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
    const results = await Promise.all(["One", "Two"].map((title) => savePitch(db, mine, words(title), null, now)));
    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(await db.projectPitch.count({ where: { userId: ids.Ana! } })).toBe(1);
  });

  it("doesn't delete a choice while someone votes for it", async () => {
    const [first, mine] = [await line("Alpha"), await who("Bo")];
    const ranking = await ballot("Bo", [first]);
    const [voted, removed] = await Promise.all([saveVote(db, mine, ranking, null, now), change({ do: "remove", id: first.slice(7) })]);
    expect([voted.ok, removed.ok].filter(Boolean)).toHaveLength(1);
  });
});

describe("what a vote can be for", () => {
  it("is any pitch or line of the list in their own section, their own pitch too", async () => {
    await pitch("Ana");
    await db.projectChoice.create({ data: { sectionId: sections.tuesday!, title: "Elsewhere", position: 1 } });
    const [ana, alpha] = [await pitchOf("Ana"), await line("Alpha")];
    expect(await saveVote(db, await who("Bo"), { ...(await ballot("Bo", [ana])), picks: [ana, alpha] }, null, now)).toMatchObject({ ok: false, status: 422, field: "picks" });
    expect(await vote("Bo", [ana, await line("Elsewhere", "tuesday")])).toMatchObject({ ok: false, status: 422, field: "picks" });
    expect(await vote("Tim", [ana])).toMatchObject({ ok: false, status: 422, field: "picks" });
    expect(await vote("Ana", [alpha, ana], { reason: "" })).toMatchObject({ ok: false, status: 422, field: "reason" });
    expect(await vote("Ana", [alpha, ana])).toMatchObject({ ok: true });
    expect(await vote("Bo", [ana, alpha])).toMatchObject({ ok: true });
    expect((await rankingOf("Ana"))?.slice(0, 2)).toEqual([["Alpha", null], ["Ana's idea", null]]);
    expect((await rankingOf("Bo"))?.slice(0, 2)).toEqual([["Ana's idea", null], ["Alpha", null]]);
  });

  it("leaves an empty place when they withdraw what they ranked, and takes back a homework without a ranking", async () => {
    await pitch("Ana");
    await vote("Ana", [await pitchOf("Ana"), await line("Alpha")]);
    await pitch("Bo", "Bo's idea", now, { credit: "YES" });
    for (const name of ["Ana", "Bo"]) expect(await withdraw(name)).toMatchObject({ ok: true, page: { own: null } });
    expect([await status("Ana"), await status("Bo")]).toEqual(["SUBMITTED", "DRAFT"]);
    expect((await rankingOf("Ana"))?.slice(0, 2)).toEqual([["A pitch that was withdrawn", "withdrawn"], ["Alpha", null]]);
    expect(await db.projectPitch.findMany({ where: { userId: ids.Bo! }, select: { live: true, title: true, problem: true, audience: true, canDo: true, lookingFor: true, credit: true } })).toEqual([{ live: null, title: "", problem: "", audience: "", canDo: [], lookingFor: "", credit: null }]);
  });

  it("keeps a vote for a pitch that's withdrawn, and never gives it to the next one", async () => {
    await pitch("Ana");
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")]);
    await withdraw("Ana");
    await pitch("Ana", "Something else");
    const bo = await page("Bo");
    expect(bo.others.map(({ id }) => `pitch:${id}`)).not.toContain(bo.vote!.picks[0]);
    expect(await status("Bo")).toBe("SUBMITTED");
    expect((await rankingOf("Bo"))?.slice(0, 2)).toEqual([["A pitch that was withdrawn", "withdrawn"], ["Alpha", null]]);
  });

  it("keeps a vote for the pitch of a closed account, without its title or a name", async () => {
    await pitch("Ana");
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")]);
    await db.user.update({ where: { id: ids.Ana! }, data: { status: "CLOSED" } });
    try {
      expect((await rankingOf("Bo"))?.slice(0, 2)).toEqual([["A pitch from an account that's gone", "gone"], ["Alpha", null]]);
      expect(JSON.stringify(await picks())).not.toMatch(new RegExp(`Ana's idea|Ana ${RUN}`));
    } finally {
      await db.user.update({ where: { id: ids.Ana! }, data: { status: "ACTIVE" } });
    }
  });

  it("says in the homework list when they have to pick again, while votes are open", async () => {
    const again = async (name: string, when = now) => (await loadWeeks(db, (await who(name)).place, ids[name]!, when)).flatMap(({ items: all }) => all).find(({ slug }) => slug === "project-pitches")?.pickAgain;
    await pitch("Ana");
    await vote("Bo", [await line("Alpha"), await pitchOf("Ana")]);
    expect([await again("Bo"), await again("Cy")]).toEqual([undefined, undefined]);
    await withdraw("Ana");
    expect(await again("Bo")).toBe(true);
    expect(await again("Bo", at(6))).toBeUndefined();
    // With a project of their own, it doesn't matter.
    await pitch("Bo", "Bo's idea", now, { credit: "YES" });
    expect(await again("Bo")).toBeUndefined();
  });

  it("says when a pitch changed after they voted for it", async () => {
    await pitch("Ana");
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")]);
    expect((await page("Bo")).others).toMatchObject([{ changed: false }]);
    await pitch("Ana", "Changed", at(3));
    expect((await page("Bo")).others).toMatchObject([{ title: "Changed", changed: true }]);
    expect((await page("Cy")).others).toMatchObject([{ title: "Changed", changed: false }]);
  });

  it("follows a fellow who changes sections, and leaves out one who was dropped or is in none", async () => {
    await pitch("Ana");
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")]);
    const titles = async (name: string) => (await page(name)).others.map(({ title }) => title);
    await db.sectionMember.updateMany({ where: { userId: ids.Ana! }, data: { sectionId: sections.tuesday! } });
    expect([await titles("Bo"), await titles("Tim")]).toEqual([[], ["Ana's idea"]]);
    expect((await rankingOf("Bo"))?.slice(0, 2)).toEqual([["Ana's idea", "away"], ["Alpha", null]]);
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
    await pitch("Ana", "Ana's idea", now, { credit: "YES" });
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")], { credit: "YES" });
    const seen = await page("Cy");
    expect(seen).toMatchObject({ own: null, vote: null, others: [{ title: "Ana's idea", by: `Ana ${RUN}` }], lines: [{ title: "Alpha" }, { title: "Beta" }, { title: "Gamma" }] });
    for (const secret of ["secret reason", "secret friend", "YES", ids.Ana!, ids.Bo!]) expect(JSON.stringify(seen), secret).not.toContain(secret);
    expect(seen.others[0]).not.toHaveProperty("credit");
    // Whoever only looks has nothing of their own there.
    expect(await loadPitchPage(db, { ...(await who("Bo")), looking: true }, now)).toMatchObject({ own: null, vote: null, start: null });
  });

  it("shows votes only to whoever makes the teams of the track", async () => {
    await pitch("Ana");
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")]);
    for (const name of ["Ana", "Bo", "Ta", "Other", "Data", "Partner"]) expect(await loadPicks(db, ids[name]!, sections.friday!, now), name).toBeNull();
    expect(await loadPicks(db, ids.Teacher!, sections.data!, now)).toBeNull();
    expect(await loadPicks(db, ids.Teacher!, "nothing", now)).toBeNull();
    const all = await picks();
    expect(all.people.find(({ userId }) => userId === ids.Bo)).toMatchObject({ vote: { reason: "A secret reason", teammates: "A secret friend" } });
    expect(all.totals).toMatchObject([{ title: "Ana's idea", places: [1, 0, 0, 0] }, { title: "Alpha", places: [0, 1, 0, 0] }, { title: "Beta", places: [0, 0, 1, 0] }, { title: "Gamma", places: [0, 0, 0, 1] }, { title: PREP.title, places: [0, 0, 0, 0] }]);
  });

  it("gives a TA the list and the pitches of their own section, without who picked what", async () => {
    await pitch("Ana");
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")]);
    const ta = (await projects("Ta"))!;
    // The TA of a section doesn't see who needs class credit, and the instructor does.
    expect(ta.pitches[0]).not.toHaveProperty("credit");
    expect((await projects("Teacher"))!.pitches[0]).toMatchObject({ credit: "NO" });
    expect(ta).toMatchObject({ mayChange: false, picksHref: null, pitches: [{ title: "Ana's idea" }] });
    expect(ta.lines.map(({ pickedBy }) => pickedBy)).toEqual([null, null, null]);
    for (const name of ["Other", "Data"]) expect(await projects(name), name).toBeNull();
    expect((await projects("Teacher"))!.lines[0]).toMatchObject({ title: "Alpha", pickedBy: [{ name: `Bo ${RUN}`, rank: 2, away: false }] });

    await vote("Ana", [await pitchOf("Ana")]);
    const work = async (name: string, of: string, when = now) => {
      const { id } = await db.submission.findUniqueOrThrow({ where: { itemId_userId: { itemId: items["project-pitches"]!, userId: ids[of]! } }, select: { id: true } });
      return loadReviewedWork(db, await viewer(name), id, when);
    };
    const pitched = await work("Ta", "Ana");
    expect(pitched).toMatchObject({ pitch: { title: "Ana's idea" }, picksHref: null });
    expect(JSON.stringify(pitched!.pitch)).not.toContain("credit");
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
    await vote("Ana", [alpha, beta], { credit: "NO" });
    await vote("Bo", [alpha, beta], { credit: "NOT_SURE" });
    await vote("Dee", [alpha, beta], { credit: "YES" });
    expect((await picks()).people.map(({ userId }) => userId)).toEqual(["Dee", "Bo", "Ana", "Cy"].map((name) => ids[name]));
  });

  it("writes in the audit log that a list or a date changed, and nothing anyone wrote", async () => {
    await pitch("Ana");
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")]);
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
    await vote("Bo", [await line("Alpha"), await line("Beta")]);
    expect(await change({ do: "remove", id: await lineId("Alpha") })).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/Hide it instead/) });
    await change({ do: "hide", id: await lineId("Alpha"), hidden: true });
    expect((await rankingOf("Bo"))?.slice(0, 2)).toEqual([["Alpha", "hidden"], ["Beta", null]]);
    expect(await vote("Cy", [await line("Alpha"), await line("Beta")])).toMatchObject({ ok: false, status: 422, field: "picks" });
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

  it("holds a choice's sizes, partner, repo and labels for whoever changes the list, and for nobody else", async () => {
    const choice = async (title: string, by = "Teacher", section = "friday") => (await projects(by, section))!.lines.find((one) => one.title === title)!;
    const usual = { sizes: { min: 3, max: 5 }, partners: [], repoUrl: "", repoLabels: [] };
    expect((await choice("Alpha")).starts).toEqual(usual);
    const has = { sizes: { min: 2, max: 4 }, partners: [ids.Partner!], repoUrl: "https://github.com/example/map", repoLabels: ["module: map"] };
    // The partner has to work with the cohort first.
    expect(await change({ do: "add", title: "Delta", about: "", ...has })).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^Only an EPL partner of this cohort/) });
    await db.partnerCohort.create({ data: { userId: ids.Partner!, cohortId: COHORT } });
    try {
      expect(await change({ do: "add", title: "Delta", about: "", ...has })).toMatchObject({ ok: true, page: { partners: [{ id: ids.Partner, name: `Partner ${RUN}` }] } });
      const delta = await choice("Delta");
      expect(delta.starts).toEqual(has);
      expect((await picks()).options.find(({ title }) => title === "Delta")).toMatchObject({ sizes: { min: 2, max: 4 } });
      expect(JSON.stringify([await projects("Ta"), await page("Ana")])).not.toMatch(/example\/map|module: map|Partner/);
      const edit = (more: Partial<Extract<ListChange, { do: "edit" }>>, expected: string) => change({ do: "edit", id: delta.id, title: "Delta", about: "", expected, ...more });
      // The same again changes nothing, and what's left out stays.
      await edit({ ...has }, delta.updatedAt);
      expect((await choice("Delta")).updatedAt).toBe(delta.updatedAt);
      await edit({ title: "Delta two" }, delta.updatedAt);
      expect((await choice("Delta two")).starts).toEqual(has);
      // Copied without the labels, because each team in a repo needs its own.
      expect(await change({ do: "copy", from: sections.friday! }, { section: "tuesday" })).toMatchObject({ ok: true });
      expect((await choice("Delta two", "Teacher", "tuesday")).starts).toEqual({ ...has, repoLabels: [] });
      await edit({ title: "Delta two", sizes: usual.sizes, partners: [], repoUrl: "", repoLabels: [] }, (await choice("Delta two")).updatedAt);
      expect((await choice("Delta two")).starts).toEqual(usual);
      expect(await db.projectChoice.findUniqueOrThrow({ where: { id: delta.id }, select: { minPeople: true, repoUrl: true } })).toEqual({ minPeople: null, repoUrl: null });
      expect(JSON.stringify(await log())).not.toMatch(/Delta|example\/map/);
    } finally {
      // With their place in the cohort, a partner is off the choices too.
      await db.partnerCohort.deleteMany({ where: { userId: ids.Partner! } });
    }
    expect((await choice("Delta two", "Teacher", "tuesday")).starts?.partners).toEqual([]);
  });

  it("needs two dates in order", async () => {
    for (const [pitches, votes] of [["2095-02-06T17:00", "2095-02-05T17:00"], ["", "2095-02-05T17:00"], ["soon", "later"]]) expect(await change({ do: "dates", pitches: pitches!, votes: votes! })).toMatchObject({ ok: false, status: 422 });
    expect(await change({ do: "dates", pitches: "2095-02-05T17:00", votes: "2095-02-05T17:00" })).toMatchObject({ ok: true, page: { dates: { set: true, clocks: { votes: "2095-02-05T17:00" } } } });
  });
});

describe("a pitch that an instructor takes off the list", () => {
  const take = async (name: string, off = true, by = "Teacher", section = "friday") => change({ do: "pitch", id: (await pitchOf(name)).slice(6), off }, { by, section });
  const again = async (name: string) => (await loadWeeks(db, (await who(name)).place, ids[name]!, now)).flatMap((week) => week.items).find(({ slug }) => slug === "project-pitches")?.pickAgain;
  const listed = async (name: string) => (await projects(name))!.pitches.map(({ title, off }) => [title, off]);

  it("isn't there for the section anymore, and stays with its writer, the TA and the instructor until it's put back", async () => {
    await pitch("Ana");
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")]);
    const { updatedAt } = (await page("Ana")).own!;
    expect((await projects("Teacher"))!.pitches).toMatchObject([{ title: "Ana's idea", off: false, pickedBy: [{ name: `Bo ${RUN}`, rank: 1, away: false }] }]);
    expect(await take("Ana")).toMatchObject({ ok: true, page: { pitches: [{ title: "Ana's idea", off: true }] } });

    for (const name of ["Bo", "Cy"]) expect(JSON.stringify(await page(name)), name).not.toMatch(/Ana's idea|secret problem/);
    // Its date is the same, so a form that's open still saves.
    expect((await page("Ana")).own).toMatchObject({ title: "Ana's idea", off: true, updatedAt });
    expect([await listed("Teacher"), await listed("Ta")]).toEqual([[["Ana's idea", true]], [["Ana's idea", true]]]);
    expect((await projects("Ta"))!.pitches[0]).toMatchObject({ pickedBy: null });
    expect((await projects("Ta"))!.pitches[0]).not.toHaveProperty("credit");

    // Whoever ranked it reads that it's gone, and nobody can rank it.
    expect([await again("Bo"), await again("Cy"), await status("Bo")]).toEqual([true, undefined, "SUBMITTED"]);
    expect((await rankingOf("Bo"))?.slice(0, 2)).toEqual([["Ana's idea", "hidden"], ["Alpha", null]]);
    for (const name of ["Ana", "Cy"]) expect(await vote(name, [await pitchOf("Ana")]), name).toMatchObject({ ok: false, status: 422, field: "picks" });

    await pitch("Ana", "Better words", at(3));
    expect((await page("Cy")).others).toEqual([]);
    expect(await take("Ana", false)).toMatchObject({ ok: true });
    expect((await page("Bo")).others).toMatchObject([{ title: "Better words" }]);
    expect(await again("Bo")).toBeUndefined();
    const entries = await log();
    expect(entries.map(({ metadata }) => (metadata as { what?: string }).what)).toEqual(["pitch_hidden", "pitch_shown"]);
    expect(JSON.stringify(entries)).not.toMatch(/idea|words/);
  });

  it("isn't its writer's project anymore, so they rank, and what they turned in stays turned in", async () => {
    await pitch("Ana", "Ana's idea", now, { credit: "YES" });
    expect(await again("Ana")).toBeUndefined();
    await take("Ana");
    expect([await status("Ana"), await again("Ana")]).toEqual(["SUBMITTED", true]);
    expect((await picks()).people.find(({ userId }) => userId === ids.Ana)).toMatchObject({ theirs: false, pitched: true, pitchOff: true, picks: [] });
    // Changing the words takes nothing back either.
    await pitch("Ana", "Ana's better idea", now, { credit: "YES" });
    expect(await status("Ana")).toBe("SUBMITTED");
    expect(await vote("Ana", [await line("Alpha")], { credit: "YES" })).toMatchObject({ ok: true });
    expect(await again("Ana")).toBeUndefined();
    // Back on the list it's their project again, and the ranking doesn't count.
    await take("Ana", false);
    expect((await picks()).people.find(({ userId }) => userId === ids.Ana)).toMatchObject({ theirs: true, pitchOff: false, vote: null });
  });

  it("doesn't ask someone on a team to rank again, until they're off it", async () => {
    await pitch("Ana", "Ana's idea", now, { credit: "YES" });
    await vote("Bo", [await pitchOf("Ana"), await line("Alpha")]);
    await db.team.create({ data: { ...inSemester(COHORT), name: `Owls ${RUN}`, track: "WEB_DEV", members: { create: ["Ana", "Bo"].map((name) => ({ userId: ids[name]!, joinedAt: now })) } } });
    await take("Ana");
    expect([await again("Ana"), await again("Bo")]).toEqual([undefined, undefined]);
    expect([(await page("Ana")).onTeam, (await page("Cy")).onTeam]).toEqual([true, false]);
    await db.teamMember.updateMany({ where: { userId: ids.Bo! }, data: { leftAt: now } });
    expect([await again("Ana"), await again("Bo")]).toEqual([undefined, true]);
  });

  it("is only for an instructor of the track, and only for a pitch of that section", async () => {
    await pitch("Ana");
    const id = (await pitchOf("Ana")).slice(6);
    for (const by of ["Ta", "Other", "Data", "Ana", "Bo"]) expect(await take("Ana", true, by), by).toMatchObject({ ok: false, status: 404 });
    expect(await take("Ana", true, "Teacher", "tuesday")).toMatchObject({ ok: false, status: 409 });
    expect(await change({ do: "pitch", id: "nothing", off: true })).toMatchObject({ ok: false, status: 409 });
    expect(await db.projectPitch.findUniqueOrThrow({ where: { id }, select: { offAt: true } })).toEqual({ offAt: null });
    await withdraw("Ana");
    expect(await change({ do: "pitch", id, off: true })).toMatchObject({ ok: false, status: 409 });
  });

  it("can't get a team, also from a draft that's open", async () => {
    await pitch("Ana", "Lost umbrellas", now, { credit: "YES" });
    const ana = await pitchOf("Ana");
    const save = () => saveTeams(db, { actorId: ids.Teacher!, sectionId: sections.friday!, asOf: at(2, 23).toISOString(), groups: [{ key: ana, teamId: null, people: [ids.Ana!] }], now });
    await take("Ana");
    expect((await picks()).options.map(({ key }) => key)).not.toContain(ana);
    expect(await save()).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/isn't on the list anymore/) });
    expect(await saveSizes(db, { actorId: ids.Teacher!, sectionId: sections.friday!, sizes: [{ key: ana, sizes: { min: 1, max: 2 } }], now })).toMatchObject({ ok: false, status: 409 });
    await take("Ana", false);
    expect(await save()).toEqual({ ok: true });
  });

  it("isn't left out of a draft that was open while it came back", async () => {
    await pitch("Ana", "Lost umbrellas", at(2, 18), { credit: "YES" });
    const id = (await pitchOf("Ana")).slice(6);
    const { updatedAt } = await db.projectPitch.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } });
    await db.projectPitch.update({ where: { id }, data: { offAt: at(2, 18), offChangedAt: at(2, 18), updatedAt } });
    const alpha = await line("Alpha");
    const save = (asOf: Date) => saveTeams(db, { actorId: ids.Teacher!, sectionId: sections.friday!, asOf: asOf.toISOString(), groups: [{ key: alpha, teamId: null, people: [ids.Ana!] }], now });
    // The draft has Ana on another project, from when their own was off the list. Then someone puts that back.
    expect(await take("Ana", false)).toMatchObject({ ok: true });
    expect(await save(at(2, 19))).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/went off the list or came back meanwhile/) });
    expect(await db.teamMember.count({ where: { userId: ids.Ana! } })).toBe(0);
    // Whoever saw that it's back can still put them there.
    expect(await save(at(2, 23))).toEqual({ ok: true });
  });

  it("isn't saved either when a pitch that someone in it ranked comes back, and its writer isn't in it", async () => {
    await pitch("Ana", "Lost umbrellas", at(2, 18));
    const ana = await pitchOf("Ana");
    await vote("Bo", [ana, await line("Alpha")], {}, at(2, 18));
    await take("Ana");
    await db.projectPitch.updateMany({ where: { id: ana.slice(6) }, data: { offChangedAt: at(2, 18), updatedAt: at(2, 18) } });
    const alpha = await line("Alpha");
    const save = (asOf: Date) => saveTeams(db, { actorId: ids.Teacher!, sectionId: sections.friday!, asOf: asOf.toISOString(), groups: [{ key: alpha, teamId: null, people: [ids.Bo!] }], now });
    expect(await take("Ana", false)).toMatchObject({ ok: true });
    expect(await save(at(2, 19))).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/wrote or ranked went off the list or came back meanwhile/) });
    expect(await save(at(2, 23))).toEqual({ ok: true });
  });

  it("goes off by the time when it's their turn, so nobody has a page from after it that doesn't know", async () => {
    await pitch("Ana");
    const id = (await pitchOf("Ana")).slice(6);
    const teacher = await viewer("Teacher");
    let time = at(2, 20);
    const { going } = await db.$transaction(async (tx) => {
      await lockSection(tx, sections.friday!);
      const going = changeList(db, teacher, sections.friday!, { do: "pitch", id, off: true }, () => time);
      await new Promise((done) => setTimeout(done, 200));
      time = at(2, 22);
      return { going };
    });
    expect(await going).toMatchObject({ ok: true });
    expect(await db.projectPitch.findUniqueOrThrow({ where: { id }, select: { offChangedAt: true } })).toEqual({ offChangedAt: at(2, 22) });
  });

  it("tells whoever takes it off whether its writer has a team", async () => {
    await pitch("Ana");
    const writerOnTeam = async (name: string) => (await projects(name))!.pitches[0]!.writerOnTeam;
    expect([await writerOnTeam("Teacher"), await writerOnTeam("Ta")]).toEqual([false, undefined]);
    await db.team.create({ data: { ...inSemester(COHORT), name: `Owls ${RUN}`, track: "WEB_DEV", members: { create: [{ userId: ids.Ana!, joinedAt: now }] } } });
    expect([await writerOnTeam("Teacher"), await writerOnTeam("Ta")]).toEqual([true, undefined]);
  });

  it("waits with the teams while an instructor puts one back right then", async () => {
    await pitch("Ana", "Lost umbrellas", at(2, 18), { credit: "YES" });
    const id = (await pitchOf("Ana")).slice(6);
    const alpha = await line("Alpha");
    const { saved } = await db.$transaction(async (tx) => {
      const { updatedAt } = await tx.projectPitch.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } });
      await tx.projectPitch.update({ where: { id }, data: { offAt: null, offChangedAt: now, updatedAt } });
      const saved = saveTeams(db, { actorId: ids.Teacher!, sectionId: sections.friday!, asOf: at(2, 19).toISOString(), groups: [{ key: alpha, teamId: null, people: [ids.Ana!] }], now });
      await untilItWaits("project_pitches");
      return { saved };
    });
    expect(await saved).toMatchObject({ ok: false, status: 409 });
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
    expect(await vote("Bo", ["prep", await line("Alpha")])).toMatchObject({ ok: true, page: { vote: { teammates: "", work: [], reason: "A secret reason" } } });
    expect(await vote("Cy", [await line("Alpha"), "prep"], { work: [] })).toMatchObject({ ok: false, status: 422, field: "work" });
    expect(await vote("Cy", [await line("Alpha"), "prep"])).toMatchObject({ ok: true, page: { vote: { teammates: "A secret friend", work: ["AI"] } } });
    expect(await vote("Dee", ["prep", "prep"])).toMatchObject({ ok: false, status: 422, field: "picks" });
    // With nothing else on the list, one is enough.
    expect(await vote("Tim", ["prep"])).toMatchObject({ ok: true });
    expect((await projects("Teacher"))!.prep.pickedBy).toEqual([{ name: `Bo ${RUN}`, rank: 1, away: false }, { name: `Cy ${RUN}`, rank: 2, away: false }]);
    expect((await projects("Ta"))!.prep.pickedBy).toBeNull();
  });

  it("tells whoever makes the teams when someone who picked it needs class credit", async () => {
    await vote("Ana", ["prep", await line("Alpha")], { credit: "YES" });
    await vote("Bo", [await line("Alpha"), "prep"], { credit: "YES" });
    await vote("Cy", ["prep", await line("Alpha")], { credit: "NO" });
    await vote("Dee", [await line("Alpha"), await line("Beta")], { credit: "YES" });
    await pitch("Ana", "Ana's idea");
    const { people } = await picks();
    expect(people.find(({ userId }) => userId === ids.Ana)).toMatchObject({ pitched: true, pitchCredit: "NO", theirs: false });
    expect(people.filter((person) => person.creditNeedsProject).map(({ userId }) => userId)).toEqual([ids.Ana]);
  });

  it("stays picked when they change sections, because every section has it", async () => {
    await vote("Ana", ["prep", await line("Alpha")]);
    await db.sectionMember.updateMany({ where: { userId: ids.Ana! }, data: { sectionId: sections.tuesday! } });
    expect((await rankingOf("Ana", "tuesday"))?.slice(0, 2)).toEqual([[PREP.title, null], ["Alpha", "away"]]);
    // The old section keeps their vote for its own choice only.
    const friday = (await projects("Teacher"))!;
    expect(friday.lines[0]!.pickedBy).toMatchObject([{ name: `Ana ${RUN}`, away: true }]);
    expect(friday.prep.pickedBy).toEqual([]);
  });
});

describe("teams from a draft", () => {
  const save = (groups: SaveTeams["groups"], { by = "Teacher", section = "friday", asOf = at(2, 23) } = {}) => saveTeams(db, { actorId: ids[by]!, sectionId: sections[section]!, asOf: asOf.toISOString(), groups, now });
  const teams = async () => (await db.team.findMany({ where: { cohortId: COHORT }, orderBy: { name: "asc" }, select: { id: true, name: true, noProject: true, sectionId: true, members: { select: { userId: true } } } })).map((team) => ({ ...team, members: team.members.map(({ userId }) => userId).sort() }));
  const of = (...names: string[]) => names.map((name) => ids[name]!).sort();

  it("become teams named after the choice, with everyone on them, and one record each", async () => {
    await pitch("Ana", "Lost umbrellas", now, { credit: "YES" });
    expect(await save([{ key: await pitchOf("Ana"), teamId: null, people: of("Ana", "Bo") }, { key: "prep", teamId: null, people: of("Cy") }])).toEqual({ ok: true });
    expect(await teams()).toMatchObject([{ name: "Lost umbrellas", noProject: false, sectionId: sections.friday, members: of("Ana", "Bo") }, { noProject: true, members: of("Cy") }]);
    const entries = await log();
    expect(entries.map(({ action }) => action).sort()).toEqual(["team.member_added", "team.member_added", "team.member_added"]);
    // Why someone is on it is in no record.
    expect(JSON.stringify(entries)).not.toMatch(/credit/i);
    // They're placed now, so an old draft with them isn't saved, and neither is the rest of it.
    expect(await save([{ key: await line("Alpha"), teamId: null, people: of("Dee", "Bo") }])).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/put on a team meanwhile/) });
    expect(await teams()).toHaveLength(2);
  });

  it("goes onto a team there is already, of the same kind", async () => {
    await save([{ key: await line("Alpha"), teamId: null, people: of("Ana") }]);
    const id = (await teams())[0]!.id;
    expect(await save([{ key: "prep", teamId: id, people: of("Bo") }])).toMatchObject({ ok: false, status: 409 });
    expect(await save([{ key: await line("Alpha"), teamId: id, people: of("Bo") }])).toEqual({ ok: true });
    expect(await teams()).toMatchObject([{ name: "Alpha", members: of("Ana", "Bo") }]);
    // A new one with the same title gets a number.
    expect(await save([{ key: await line("Alpha"), teamId: null, people: of("Cy") }])).toEqual({ ok: true });
    expect((await teams()).map(({ name }) => name)).toEqual(["Alpha", "Alpha 2"]);
  });

  it("is all or nothing, and only for who's in the section and what's on its list", async () => {
    const alpha = await line("Alpha");
    const hidden = await line("Beta");
    await change({ do: "hide", id: hidden.slice(7), hidden: true });
    expect(await save([{ key: alpha, teamId: null, people: of("Ana") }, { key: hidden, teamId: null, people: of("Bo") }])).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/isn't on the list anymore/) });
    for (const name of ["Tim", "Ta", "Partner"]) expect(await save([{ key: alpha, teamId: null, people: of("Ana", name) }]), name).toMatchObject({ ok: false });
    await db.cohortMembership.updateMany({ where: { userId: ids.Bo! }, data: { droppedAt: now } });
    expect(await save([{ key: alpha, teamId: null, people: of("Ana", "Bo") }])).toMatchObject({ ok: false, status: 409 });
    expect(await teams()).toEqual([]);
  });

  const staffSee = async () => (await loadTeams(db, (await loadManager(db, ids.Teacher!, now))!, COHORT, "SPRING", { at: now }))!.teams;
  const as = (name: string) => ({ userId: ids[name]!, roles: ["FELLOW" as const], dropped: false });
  /** What the dashboard and the team's page say, which is the same. */
  const reads = async (name: string, when = now) => {
    const [own] = await teamsOf(db, as(name), async () => ({ state: "unavailable" }), async () => ({ state: "off" }), when);
    const [page] = await loadOwnTeams(db, as(name), when);
    expect(own?.from).toEqual(page?.from);
    return { from: own?.from ?? null, next: own?.next ?? null, project: own?.project };
  };

  it("know the pitch they came from, for whoever may read that pitch, and nothing of it is copied", async () => {
    await pitch("Ana", "Lost umbrellas", now, { credit: "YES" });
    const ana = await pitchOf("Ana");
    await save([{ key: ana, teamId: null, people: of("Ana", "Bo") }]);
    for (const name of ["Ana", "Bo"]) expect(await reads(name), name).toMatchObject({ project: "", next: "roles" satisfies NextStep, from: { title: "Lost umbrellas", by: `Ana ${RUN}`, pitch: { problem: "A secret problem" } } });
    const [team] = await staffSee();
    expect(team).toMatchObject({ project: "", repoUrl: null, from: { title: "Lost umbrellas", repoUrl: "", partners: [] } });
    expect(JSON.stringify([await reads("Bo"), team])).not.toMatch(/credit/i);
    expect(await db.team.findUniqueOrThrow({ where: { id: team!.id }, select: { project: true, pitchId: true } })).toEqual({ project: "", pitchId: ana.slice(6) });
    // It isn't theirs to read once they're in another section, and it is for whoever stays.
    await db.sectionMember.updateMany({ where: { userId: ids.Bo! }, data: { sectionId: sections.tuesday! } });
    expect([(await reads("Bo")).from, (await reads("Ana")).from?.title]).toEqual([null, "Lost umbrellas"]);
    await db.sectionMember.updateMany({ where: { userId: ids.Bo! }, data: { sectionId: sections.friday! } });
    // Off the list it's for its writer's page and for staff.
    await change({ do: "pitch", id: ana.slice(6), off: true });
    expect([(await reads("Bo")).from, (await staffSee())[0]!.from?.title]).toEqual([null, "Lost umbrellas"]);
    await change({ do: "pitch", id: ana.slice(6), off: false });
    // Whoever reads other tracks' teams doesn't get it either.
    const other = await loadManager(db, ids.Data!, now);
    expect((await loadTeams(db, other!, COHORT, "SPRING", { at: now }))!.teams[0]).not.toHaveProperty("from");
    await withdraw("Ana");
    expect([(await reads("Bo")).from, (await staffSee())[0]!.from]).toEqual([null, undefined]);
  });

  it("know the choice they came from, and only staff read its partner, repo and labels", async () => {
    await db.partnerCohort.create({ data: { userId: ids.Partner!, cohortId: COHORT } });
    try {
      const alpha = (await line("Alpha")).slice(7);
      const { updatedAt } = await db.projectChoice.findUniqueOrThrow({ where: { id: alpha }, select: { updatedAt: true } });
      expect(await change({ do: "edit", id: alpha, title: "Alpha", about: "Build a map.", expected: updatedAt.toISOString(), partners: [ids.Partner!], repoUrl: "https://github.com/example/map", repoLabels: ["module: map"] })).toMatchObject({ ok: true });
      await save([{ key: `choice:${alpha}`, teamId: null, people: of("Bo") }, { key: await line("Beta"), teamId: null, people: of("Cy") }, { key: "prep", teamId: null, people: of("Dee") }]);
      expect(await reads("Bo")).toEqual({ project: "", next: "meet", from: { title: "Alpha", by: null, about: "Build a map.", pitch: null } });
      expect([(await reads("Cy")).next, await reads("Dee")]).toEqual(["roles", { project: "", next: "prep", from: null }]);
      const all = await staffSee();
      const [first, second] = ["Alpha", "Beta"].map((name) => all.find((team) => team.name === name)!);
      // The partner doesn't see the team before staff save it with them. It only doesn't start with a sprint here.
      expect(first).toMatchObject({ plansHere: false, partners: [], repoUrl: null, from: { fresh: true, partners: [ids.Partner], repoUrl: "https://github.com/example/map", repoLabels: ["module: map"] } });
      expect(second).toMatchObject({ plansHere: true, from: { partners: [], repoUrl: "" } });
      // Once someone saved the form, what they left empty doesn't come back in it.
      expect(await saveTeam(db, { actorId: ids.Teacher!, now, id: first.id, cohortId: COHORT, term: "SPRING", track: "WEB_DEV", name: "Alpha", sectionId: sections.friday!, project: "", projectUrl: "", repoUrl: "", repoLabels: [], partners: [] })).toEqual({ ok: true });
      expect((await staffSee()).map(({ name, from }) => [name, from?.fresh])).toEqual(expect.arrayContaining([["Alpha", false], ["Beta", true]]));
      // Two weeks later nobody is new, and a team that never picked roles still has to.
      expect([(await reads("Bo", at(18))).next, (await reads("Cy", at(18))).next]).toEqual([null, "roles"]);
      // Nobody ranked it, so it can go. The team stays.
      await change({ do: "remove", id: alpha });
      expect(await reads("Bo")).toMatchObject({ from: null });
    } finally {
      await db.partnerCohort.deleteMany({ where: { userId: ids.Partner! } });
    }
  });

  it("can be for a pitch or a choice too when staff add them by hand, while it's on a list of their track", async () => {
    await pitch("Ana", "Lost umbrellas");
    const [ana, alpha] = [`pitch:${(await pitchOf("Ana")).slice(6)}`, `choice:${(await line("Alpha")).slice(7)}`] as const;
    const page = async () => (await loadTeams(db, (await loadManager(db, ids.Teacher!, now))!, COHORT, "SPRING", { at: now }))!;
    expect((await page()).choices!.map(({ key, title, sectionId }) => [key, title, sectionId]).slice(0, 2)).toEqual([[ana, "Lost umbrellas", sections.friday], [alpha, "Alpha", sections.friday]]);
    // Not for whoever can't change those teams.
    expect((await loadTeams(db, (await loadManager(db, ids.Data!, now))!, COHORT, "SPRING", { at: now }))!.choices).toEqual([]);
    const byHand = (id: string | null, madeFor?: Exclude<Picked, "prep"> | null, more: object = {}) => saveTeam(db, { actorId: ids.Teacher!, now, id, cohortId: COHORT, term: "SPRING", track: "WEB_DEV", name: "By hand", sectionId: sections.friday!, project: "", projectUrl: "", ...(madeFor !== undefined && { madeFor }), ...more });
    expect(await byHand(null, ana)).toEqual({ ok: true });
    const { id } = (await teams())[0]!;
    await db.teamMember.create({ data: { teamId: id, userId: ids.Bo!, joinedAt: now } });
    expect(await reads("Bo")).toMatchObject({ from: { title: "Lost umbrellas" } });
    // The instructor reads which team it is before taking the pitch off.
    expect((await projects("Teacher"))!.pitches).toMatchObject([{ teams: ["By hand"] }]);
    expect((await projects("Ta"))!.pitches[0]).not.toHaveProperty("teams");
    expect((await picks()).teams).toMatchObject([{ name: "By hand", for: ana }]);
    // Left out it stays, also once it's off the list. Nobody can pick it anymore then.
    await change({ do: "pitch", id: ana.slice(6), off: true });
    const forWhat = () => db.team.findUniqueOrThrow({ where: { id }, select: { pitchId: true, choiceId: true } });
    expect(await byHand(id)).toEqual({ ok: true });
    expect(await forWhat()).toEqual({ pitchId: ana.slice(6), choiceId: null });
    expect(await byHand(id, alpha)).toEqual({ ok: true });
    expect(await forWhat()).toEqual({ pitchId: null, choiceId: alpha.slice(7) });
    for (const wrong of [ana, "choice:nothing"] as const) expect(await byHand(id, wrong), wrong).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^What you picked for this team/) });
    expect(await byHand(id, undefined, { noProject: true })).toEqual({ ok: true });
    expect(await forWhat()).toEqual({ pitchId: null, choiceId: null });
    const entries = await db.auditLog.findMany({ where: { targetId: id }, orderBy: { createdAt: "asc" }, select: { metadata: true } });
    expect(entries.map(({ metadata }) => (metadata as { to: { madeFor?: string } }).to.madeFor)).toEqual(["for a pitch", "for a pitch", "for a choice of the voting list", undefined]);
    expect(JSON.stringify(entries)).not.toMatch(/umbrellas|Alpha/);
    await db.auditLog.deleteMany({ where: { targetId: id } });
  });

  it("isn't saved once someone in it changed their pitch or their ranking", async () => {
    await pitch("Ana", "Lost umbrellas", now);
    const alpha = await line("Alpha");
    const groups = [{ key: alpha, teamId: null, people: of("Ana", "Bo") }];
    // Now it's for class credit, so Ana has a project of their own.
    await pitch("Ana", "Lost umbrellas", at(2, 21), { credit: "YES" });
    const older = { ok: false, status: 409, message: expect.stringMatching(/changed their pitch or their ranking meanwhile/) };
    expect(await save(groups, { asOf: at(2, 20) })).toMatchObject(older);
    expect(await save([{ key: alpha, teamId: null, people: of("Bo", "Cy") }], { asOf: at(2, 20) })).toEqual({ ok: true });
    expect(await vote("Dee", [alpha], {}, at(2, 22))).toMatchObject({ ok: true });
    expect(await save([{ key: alpha, teamId: null, people: of("Dee") }], { asOf: at(2, 21) })).toMatchObject(older);
    // Staff saw it, and still want something else.
    expect(await save([{ key: alpha, teamId: null, people: of("Ana", "Dee") }], { asOf: at(2, 22) })).toEqual({ ok: true });
  });

  it("isn't saved on a pitch that changed, also when its writer isn't in the draft", async () => {
    await pitch("Ana", "Lost umbrellas", now);
    const ana = await pitchOf("Ana");
    const groups = [{ key: ana, teamId: null, people: of("Bo", "Cy") }];
    // Ana ranked nothing, so the page had nobody to draft there. Now it's their project.
    await pitch("Ana", "Lost umbrellas", at(2, 21), { credit: "YES" });
    expect(await save(groups, { asOf: at(2, 20) })).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^A pitch in this draft was changed meanwhile/) });
    expect(await teams()).toEqual([]);
    expect(await save(groups, { asOf: at(2, 21) })).toEqual({ ok: true });
  });

  it("isn't saved on a choice that got another title, because a team is named after it", async () => {
    const alpha = await line("Alpha");
    const groups = [{ key: alpha, teamId: null, people: of("Bo", "Cy") }];
    const { updatedAt } = await db.projectChoice.findUniqueOrThrow({ where: { id: alpha.slice(7) }, select: { updatedAt: true } });
    expect(await change({ do: "edit", id: alpha.slice(7), title: "Delta", about: "", expected: updatedAt.toISOString() })).toMatchObject({ ok: true });
    expect(await save(groups, { asOf: at(2, 19) })).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^A choice in this draft was changed meanwhile/) });
    expect(await teams()).toEqual([]);
    expect(await save(groups)).toEqual({ ok: true });
    expect(await teams()).toMatchObject([{ name: "Delta" }]);
  });

  it("waits for a choice that gets another title right then", async () => {
    const alpha = await line("Alpha");
    const { saved } = await db.$transaction(async (tx) => {
      await tx.projectChoice.update({ where: { id: alpha.slice(7) }, data: { title: "Delta", updatedAt: at(3) } });
      const saved = save([{ key: alpha, teamId: null, people: of("Bo", "Cy") }]);
      await untilItWaits('FROM "project_choices"');
      return { saved };
    });
    expect(await saved).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^A choice in this draft was changed meanwhile/) });
    expect(await teams()).toEqual([]);
  });

  it("goes on while someone saves their own ranking, because that waits for their account", async () => {
    const alpha = await line("Alpha");
    // Their own save holds the section first, and then waits for their account.
    const { saved } = await db.$transaction(async (tx) => {
      await lockSection(tx, sections.friday!);
      return { saved: await save([{ key: alpha, teamId: null, people: of("Bo", "Cy") }]) };
    });
    expect(saved).toEqual({ ok: true });
    expect(await teams()).toMatchObject([{ name: "Alpha" }]);
  });

  it("isn't saved for a pitch that's withdrawn right then", async () => {
    await pitch("Ana", "Lost umbrellas", now);
    const ana = await pitchOf("Ana");
    const { saved } = await db.$transaction(async (tx) => {
      await tx.projectPitch.update({ where: { id: ana.slice(6) }, data: { live: null, title: "" } });
      const saved = save([{ key: ana, teamId: null, people: of("Bo") }]);
      await new Promise((done) => setTimeout(done, 200));
      return { saved };
    });
    expect(await saved).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/isn't on the list anymore/) });
    expect(await teams()).toEqual([]);
  });

  it("can be saved only by whoever changes the teams of the track, and so can the sizes", async () => {
    const alpha = await line("Alpha");
    const sizes = [{ key: alpha, sizes: { min: 2, max: 3 } }];
    for (const by of ["Ana", "Ta", "Other", "Data", "Partner"]) {
      expect(await save([{ key: alpha, teamId: null, people: of("Ana") }], { by }), by).toMatchObject({ ok: false });
      expect(await saveSizes(db, { actorId: ids[by]!, sectionId: sections.friday!, sizes, now }), by).toMatchObject({ ok: false });
    }
    expect(await teams()).toEqual([]);
    expect(await db.projectChoice.count({ where: { sectionId: sections.friday!, minPeople: { not: null } } })).toBe(0);
  });

  it("goes by sizes that staff set, and by ours until then", async () => {
    await pitch("Ana", "Mine", now, { credit: "YES" });
    await pitch("Bo", "Alone", now, { solo: true, lookingFor: "" });
    const [ana, bo, alpha] = [await pitchOf("Ana"), await pitchOf("Bo"), await line("Alpha")];
    const options = async () => Object.fromEntries((await picks()).options.map(({ key, sizes, owner, alone }) => [key, { ...sizes, owner, alone }]));
    expect(await options()).toMatchObject({ [ana]: { min: 1, max: 5, owner: ids.Ana }, [bo]: { min: 1, max: 1, alone: ids.Bo, owner: null }, [alpha]: { min: 3, max: 5, owner: null }, prep: { min: 1 } });
    const { updatedAt } = (await page("Ana")).own!;
    const set = (sizes: Parameters<typeof saveSizes>[1]["sizes"]) => saveSizes(db, { actorId: ids.Teacher!, sectionId: sections.friday!, sizes, now });
    expect(await set([{ key: ana, sizes: { min: 2, max: 4 } }, { key: alpha, sizes: { min: 2, max: 6 } }, { key: "prep", sizes: { min: 3, max: 9 } }])).toEqual({ ok: true });
    expect(await options()).toMatchObject({ [ana]: { min: 2, max: 4 }, [alpha]: { min: 2, max: 6 }, prep: { min: 3, max: 9 } });
    // The pitch itself didn't change, so a form that's open still saves.
    expect((await page("Ana")).own!.updatedAt).toBe(updatedAt);
    // Our own size isn't kept as theirs.
    await set([{ key: alpha, sizes: { min: 3, max: 5 } }]);
    expect(await db.projectChoice.findUniqueOrThrow({ where: { id: alpha.slice(7) }, select: { minPeople: true, maxPeople: true } })).toEqual({ minPeople: null, maxPeople: null });
    // Also with the id of something on the list, when it says that a pitch is a choice or the other way around.
    for (const key of ["choice:nothing", `pitch:${alpha.slice(7)}`, `choice:${ana.slice(6)}`] as const) expect(await set([{ key, sizes: { min: 1, max: 2 } }]), key).toMatchObject({ ok: false, status: 409 });
  });

  it("doesn't let the list's form write over sizes that were saved with the picks", async () => {
    const alpha = await line("Alpha");
    const { updatedAt } = (await projects("Teacher"))!.lines.find(({ title }) => title === "Alpha")!;
    const edit = (min: number, max: number, sizesFrom: { min: number; max: number }) => change({ do: "edit", id: alpha.slice(7), title: "Alpha", about: "", expected: updatedAt, sizes: { min, max }, sizesFrom });
    expect(await saveSizes(db, { actorId: ids.Teacher!, sectionId: sections.friday!, sizes: [{ key: alpha, sizes: { min: 2, max: 5 } }], now })).toEqual({ ok: true });
    const sizes = async () => (await picks()).options.find(({ key }) => key === alpha)!.sizes;
    expect(await edit(3, 6, { min: 3, max: 5 })).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^Someone else changed the sizes/) });
    expect(await sizes()).toEqual({ min: 2, max: 5 });
    expect(await edit(2, 6, { min: 2, max: 5 })).toMatchObject({ ok: true });
    expect(await sizes()).toEqual({ min: 2, max: 6 });
  });

  it("sets a size after a pitch that's being saved, so the pitch keeps its new date", async () => {
    await pitch("Ana", "Mine", now);
    const ana = await pitchOf("Ana");
    const { saved } = await db.$transaction(async (tx) => {
      await lockSection(tx, sections.friday!);
      await tx.projectPitch.update({ where: { id: ana.slice(6) }, data: { title: "Newer", updatedAt: at(3) } });
      const saved = saveSizes(db, { actorId: ids.Teacher!, sectionId: sections.friday!, sizes: [{ key: ana, sizes: { min: 2, max: 4 } }], now });
      await untilItWaits("FOR NO KEY UPDATE");
      return { saved };
    });
    expect(await saved).toEqual({ ok: true });
    expect((await page("Ana")).own).toMatchObject({ title: "Newer", updatedAt: at(3).toISOString() });
    expect((await picks()).options.find(({ key }) => key === ana)).toMatchObject({ sizes: { min: 2, max: 4 } });
  });

  it("finds a name that's free", () => {
    expect(freeName("Alpha", [])).toBe("Alpha");
    expect(freeName("Alpha", ["alpha", "Alpha 2"])).toBe("Alpha 3");
    expect(freeName("x".repeat(80), ["x".repeat(60)])).toBe(`${"x".repeat(58)} 2`);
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
