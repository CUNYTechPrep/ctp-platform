// Standup notes against the local Postgres (DATABASE_URL): who writes them, who reads them, and that both versions stay.

import "dotenv/config";
import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import { loadOwnSprints, loadSprintToRead } from "../team-plan/sprints";
import { loadEntryActivity } from "../homework/entry-activity";
import { loadTeamWork } from "../team-badges/work";
import { NO_STANDUP } from "./notes";
import { loadStandups, loadTeamStandups, saveStandup, standupsOf } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `standup-${RUN}`;
const SEMESTER = `${COHORT}:spring`;
const REPO = `made-up-${RUN}`;
const ids: Record<string, string> = {};
const stays: Record<string, string> = {};
let [cohortId, sectionId, teamId] = ["", "", ""];
/** Weeks 3 and 4 are Sprint 1, with classes on March 5 and 12. */
const at = (day: number, hour = 20) => new Date(Date.UTC(2094, 2, day, hour));
const CLASS = at(5);

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } })).id;
  for (const name of ["Ana", "Bo", "Cy", "Out"]) {
    ids[name] = (await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, role: "FELLOW", accounts: { create: { providerId: "github", accountId: `${name}-${randomInt(1e9)}` } } } })).id;
    await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
  }
  sectionId = (await db.section.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: [{ week: 3, startsAt: CLASS }, { week: 4, startsAt: at(12) }, { week: 5, startsAt: at(19) }] } } })).id;
});
beforeEach(async () => {
  await db.team.deleteMany({ where: { cohortId } });
  teamId = (await db.team.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "Owls", sectionId, repoUrl: `https://github.com/${REPO}/map`, roles: { create: { sprint: 1, role: "TPM", userId: ids.Ana! } }, members: { create: ["Ana", "Bo", "Cy"].map((name) => ({ userId: ids[name]!, joinedAt: at(1) })) } } })).id;
  for (const { id, user } of await db.teamMember.findMany({ where: { teamId }, select: { id: true, user: { select: { name: true } } } })) stays[user.name] = id;
});
afterAll(async () => {
  await db.gitHubRepo.deleteMany({ where: { id: REPO } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

const save = (by: string, about: string, did: string, { week = 3, seen = null as string | null, standIn = false, now = CLASS } = {}) => saveStandup(db, { actorId: ids[by]!, teamId, week, member: stays[about]!, ...NO_STANDUP, did, seen, standIn }, now);
const page = async (who: string, week: number | null = null, now = CLASS) => (await loadTeamStandups(db, ids[who]!, week, now))[0];
const about = async (who: string, reader = "Cy") => (await page(reader))!.people.find(({ name }) => name === who)!;

it("lets the TPM write, and someone else once they say the TPM isn't there", async () => {
  expect(await save("Ana", "Bo", "Search")).toEqual({ ok: true });
  expect(await save("Bo", "Cy", "The map")).toMatchObject({ ok: false, status: 409 });
  expect(await save("Bo", "Cy", "The map", { standIn: true })).toEqual({ ok: true });
  expect(await about("Bo")).toMatchObject({ note: { did: "Search", by: "Ana" }, own: null });
  expect(await about("Cy")).toMatchObject({ note: { did: "The map", by: "Bo" }, own: null });
  expect((await page("Cy"))!.tpm).toEqual({ name: "Ana", you: false });
  // Without a TPM, anyone on the team can.
  await db.teamRole.deleteMany({ where: { teamId } });
  expect(await save("Cy", "Ana", "Planned the week")).toEqual({ ok: true });
});

it("has nothing for a team without a project, and keeps what was written before", async () => {
  await save("Ana", "Bo", "Search");
  await db.teamRole.deleteMany({ where: { teamId } });
  await db.team.update({ where: { id: teamId }, data: { noProject: true, repoUrl: null } });
  expect(await page("Bo")).toBeUndefined();
  expect(await save("Bo", "Bo", "My own")).toMatchObject({ ok: false });
  const [sprint] = await loadStandups(db, ids.Bo!, [SEMESTER], undefined, CLASS);
  expect(sprint!.notes).toMatchObject([{ week: 3, open: false, note: { did: "Search" } }]);
});

it("keeps what the team wrote when a fellow writes their own", async () => {
  await save("Ana", "Bo", "Search");
  expect(await save("Bo", "Bo", "Search, with tests", { now: at(6) })).toEqual({ ok: true });
  expect(await about("Bo")).toMatchObject({ note: { did: "Search", by: "Ana" }, own: { did: "Search, with tests", by: null } });
  // Taking their own away leaves the other one.
  expect(await save("Bo", "Bo", " ", { seen: at(6).toISOString() })).toEqual({ ok: true });
  expect(await about("Bo")).toMatchObject({ note: { did: "Search" }, own: null });
});

it("doesn't write over what someone hasn't seen", async () => {
  await save("Ana", "Bo", "Search");
  expect(await save("Ana", "Bo", "Something else")).toMatchObject({ ok: false, status: 409 });
  expect(await save("Ana", "Bo", "Something else", { seen: CLASS.toISOString() })).toEqual({ ok: true });
});

it("is only for the people on the team, from an hour before that class", async () => {
  expect(await save("Out", "Bo", "Hello", { standIn: true })).toMatchObject({ ok: false, status: 404 });
  expect(await page("Out")).toBeUndefined();
  expect(await save("Ana", "Bo", "Search", { week: 4 })).toMatchObject({ ok: false, status: 409 });
  expect(await save("Ana", "Bo", "Search", { now: at(5, 18) })).toMatchObject({ ok: false, status: 409 });
  expect(await save("Ana", "Bo", "Search", { now: at(5, 19) })).toEqual({ ok: true });
  expect(await page("Ana", null, at(4))).toMatchObject({ weeks: [], week: null, sprint: 0, opens: { week: 3, at: at(5, 19).toISOString(), wait: 23 * 3_600_000 } });
  expect(await page("Ana", 3, at(12))).toMatchObject({ weeks: [4, 3], week: 3, sprint: 1, opens: null });
  expect(await page("Ana", null, at(12, 18))).toMatchObject({ week: 3, opens: { week: 4, at: at(12, 19).toISOString(), wait: 3_600_000 } });
  expect(await page("Ana", null, at(19))).toMatchObject({ week: 5, sprint: 2, opens: null });
  // Someone who left can't write anymore, and nobody writes about them.
  await db.teamMember.update({ where: { id: stays.Cy! }, data: { leftAt: at(6) } });
  expect(await save("Cy", "Cy", "Hello", { now: at(7) })).toMatchObject({ ok: false, status: 404 });
  expect(await save("Ana", "Cy", "Hello", { now: at(7) })).toMatchObject({ ok: false, status: 409 });
});

it("doesn't save anything about an account that's removed meanwhile", async () => {
  // Removing it has the lock on the account, and this waits for that.
  const { late } = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${ids.Bo!} FOR UPDATE`;
    const late = save("Ana", "Bo", "Search");
    await new Promise((done) => setTimeout(done, 200));
    await tx.teamMember.update({ where: { id: stays.Bo! }, data: { leftAt: at(5) } });
    return { late };
  });
  expect(await late).toMatchObject({ ok: false, status: 409 });
  expect(await db.standupNote.count({ where: { teamId } })).toBe(0);
});

it("gives a fellow theirs by sprint, and leaves out a track that isn't the reader's", async () => {
  await save("Ana", "Bo", "Search");
  await save("Bo", "Bo", "Quiet hours", { week: 4, now: at(12) });
  expect(await loadStandups(db, ids.Bo!, [SEMESTER])).toMatchObject([{ sprint: 1, weeks: [3, 4], notes: [{ week: 4, team: "Owls", note: null, own: { did: "Quiet hours" } }, { week: 3, note: { did: "Search" }, own: null }] }]);
  expect(await loadStandups(db, ids.Bo!, [SEMESTER], ({ track }) => track === "DATA_SCIENCE")).toEqual([]);
  expect(await loadStandups(db, ids.Cy!, [SEMESTER])).toEqual([]);
  // They can write their own only while they're on that team.
  const open = async () => (await loadStandups(db, ids.Bo!, [SEMESTER], undefined, at(12)))[0]!.notes.map((one) => one.open);
  expect(await open()).toEqual([true, true]);
  // Nobody filled in anything about Cy, who joined after the first class.
  await db.teamMember.update({ where: { id: stays.Cy! }, data: { joinedAt: at(6) } });
  expect(await loadStandups(db, ids.Cy!, [SEMESTER], undefined, at(12))).toMatchObject([{ sprint: 1, notes: [{ week: 4, team: "Owls", teamId, open: true, note: null, own: null }] }]);
  // A team that plans somewhere else has no standups to write here. What was written stays to read.
  await db.team.update({ where: { id: teamId }, data: { plansHere: false } });
  expect([await open(), await loadStandups(db, ids.Cy!, [SEMESTER], undefined, at(12))]).toEqual([[false, false], []]);
  await db.team.update({ where: { id: teamId }, data: { plansHere: true } });
  await db.teamMember.update({ where: { id: stays.Bo! }, data: { leftAt: at(11) } });
  expect(await open()).toEqual([false, false]);
  expect((await standupsOf(db, [teamId], 3))(teamId, ids.Bo!)).toMatchObject({ note: { did: "Search" }, own: null });
});

it("shows a track's teachers the last standup there was", async () => {
  await save("Ana", "Bo", "Search");
  const viewer = { userId: "teacher", places: [{ sectionId, sectionName: "Friday", sectionSlug: "friday", cohortId, semesterId: SEMESTER, track: "WEB_DEV" as const, role: "INSTRUCTOR" as const }] };
  const work = async (now: Date) => (await loadTeamWork(db, { id: "x", name: "x", semesterId: SEMESTER, track: "WEB_DEV" }, { viewer, section: null, week: null, now })).teams[0]!;
  // The page is on Week 4 as soon as the class of Week 3 is over.
  const team = await work(at(6));
  expect(team.standup).toBe(3);
  expect(team.people.find(({ name }) => name === "Bo")!.standup).toMatchObject({ note: { did: "Search", by: "Ana" } });
  expect(await work(at(4))).toMatchObject({ standup: null });
  // From an hour before the class, like the page where they write it.
  expect([(await work(at(5, 18))).standup, (await work(at(5, 19))).standup]).toEqual([null, 3]);
});

it("shows a team without a section by the first class of its track", async () => {
  const { id } = await db.section.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "Tuesday", slug: "tuesday", classSessions: { create: [{ week: 3, startsAt: at(2) }] } } });
  try {
    const viewer = { userId: "teacher", places: [{ sectionId, sectionName: "Friday", sectionSlug: "friday", cohortId, semesterId: SEMESTER, track: "WEB_DEV" as const, role: "INSTRUCTOR" as const }] };
    const work = async () => (await loadTeamWork(db, { id: "x", name: "x", semesterId: SEMESTER, track: "WEB_DEV" }, { viewer, section: null, week: null, now: at(3) })).teams[0]!;
    // Tuesday had its class, and Friday's is still ahead.
    expect(await work()).toMatchObject({ standup: null });
    await db.team.update({ where: { id: teamId }, data: { sectionId: null } });
    expect(await save("Ana", "Bo", "Search", { now: at(3) })).toEqual({ ok: true });
    const team = await work();
    expect(team.standup).toBe(3);
    expect(team.people.find(({ name }) => name === "Bo")!.standup).toMatchObject({ note: { did: "Search", by: "Ana" } });
  } finally {
    await db.section.delete({ where: { id } });
  }
});

/** What Ana and Bo did in the team's repo. It stays for the tests after the first one that asks. */
async function addRepo() {
  if ((await db.gitHubRepo.count({ where: { id: REPO } })) > 0) return;
  const [ana, bo] = await Promise.all(["Ana", "Bo"].map(async (name) => (await db.account.findFirstOrThrow({ where: { userId: ids[name]! }, select: { accountId: true } })).accountId));
  const pull = (number: number, title: string, authorId: string, closed: number | null, mergeSha: string | null = null, more = {}) => ({ number, pull: true, title, labels: [], assigneeIds: [], authorId, closedAt: closed === null ? null : at(closed), mergeSha, changedAt: at(6), ...more });
  await db.gitHubRepo.create({ data: { id: REPO, installationId: REPO, fullName: `${REPO}/map`, private: true, issues: { create: [pull(1, "Before the week", bo!, 4, "a"), pull(2, "Search", bo!, 6, "b"), pull(3, "Quiet hours", bo!, null), pull(4, "The map", ana!, 7, "c"), pull(5, "A draft", bo!, null, null, { draft: true }), pull(6, "Given up", bo!, 6), pull(7, "Opened then", bo!, 12, "d", { openedAt: at(6) }), pull(8, "Colors", ana!, null)] }, comments: { create: [[1, 8, 6], [2, 8, 7], [3, 4, 6], [4, 9, 6], [5, 8, 4]].map(([n, number, day]) => ({ id: `${REPO}-${n}`, pull: number!, authorId: bo!, at: at(day!) })) }, reviews: { create: [[1, 4, 6], [2, 4, 7], [3, 2, 6], [4, 4, 4]].map(([n, number, day]) => ({ id: `${REPO}-${n}`, pull: number!, reviewerId: bo!, submittedAt: at(day!) })) } } });
}

it("puts a week's standup, role and GitHub work next to their own entry", async () => {
  await save("Ana", "Bo", "Search", { week: 4, now: at(12) });
  const place = { sectionId, sectionName: "Friday", sectionSlug: "friday", cohortId, semesterId: SEMESTER, track: "WEB_DEV" as const };
  const activity = (who: string, week = 3, now = at(10)) => loadEntryActivity(db, { place, userId: ids[who]!, week, now });
  expect(await activity("Bo")).toMatchObject({ standups: [{ week: 4, team: "Owls" }], roles: [], gitHub: null, without: ["Owls"] });
  expect(await activity("Ana")).toMatchObject({ standups: [], sprint: 1, roles: ["TPM"] });

  await addRepo();
  const of = async (...asked: Parameters<typeof activity>) => {
    const { gitHub } = await activity(...asked);
    return Object.fromEntries(Object.entries(gitHub!).map(([group, pulls]) => [group, pulls.map(({ number, title, state }) => `#${number} ${title}: ${state}`)]));
  };
  const others = { reviewed: ["#4 The map: merged"], commented: ["#8 Colors: open", "#9 Pull request: null"] };
  // Each pull request is there once: two reviews are one, and so are a review and a comment. A review on their own isn't one.
  const mine = await of("Bo");
  expect({ ...mine, commented: mine.commented!.sort() }).toEqual({ created: ["#7 Opened then: merged", "#6 Given up: closed", "#5 A draft: draft", "#3 Quiet hours: open", "#2 Search: merged"], ...others });
  expect((await activity("Bo")).gitHub!.created[0]).toMatchObject({ isPrivate: true, link: `https://github.com/${REPO}/map/pull/7` });
  // Once the week is over, what's open now isn't from it.
  expect((await of("Bo", 3, at(13))).created).toEqual(["#7 Opened then: merged", "#6 Given up: closed", "#2 Search: merged"]);
  expect(await of("Cy")).toEqual({ created: [], reviewed: [], commented: [] });
});

it("opens a team's plan for its own people, and for whoever may see who's doing what there", async () => {
  await addRepo();
  await save("Ana", "Bo", "Search", { week: 4, now: at(12) });
  const own = (who: string, week: number | null, now = at(12)) => loadOwnSprints(db, ids[who]!, { sprint: null, week }, now);
  const [owls] = await own("Ana", 4);
  expect(owls).toMatchObject({ name: "Owls", sprint: 1, standup: { week: 4 } });
  // The plan itself only names who opened a pull request that's for none of its features, and never who reviewed one.
  const { also, ...work } = owls!.work!;
  expect(JSON.stringify(work)).not.toMatch(/Ana|"Bo"|assignee|author|reviewer/);
  expect(also.map(({ number, by }) => [number, by?.name])).toEqual([[3, "Bo"], [5, "Bo"], [8, "Ana"]]);
  // And there's no other name or number of a person in it.
  expect(JSON.stringify(also.map(({ by, ...pull }) => ({ ...pull, by: by && Object.keys(by).sort() })))).not.toMatch(/Ana|"Bo"|assignee|author|reviewer/);
  expect(also.every(({ by }) => by && Object.keys(by).sort().join() === "member,name")).toBe(true);
  expect(owls!.standup!.people.find(({ name }) => name === "Bo")!.note).toMatchObject({ did: "Search" });
  // A class that's still ahead has no boxes yet, and never those of another week.
  expect((await own("Ana", null, at(2)))[0]!.standup).toBeNull();

  const places = [{ semesterId: SEMESTER, track: "WEB_DEV" as const }];
  const staff = { id: "staff", roles: ["STAFF" as const], staffRoles: ["WEB_DEV" as const], extraPermissions: [] };
  const read = await loadSprintToRead(db, places, staff, owls!.id, { sprint: null, week: 4 }, at(12));
  expect(read).toMatchObject({ name: "Owls", notes: [{ week: 4 }, { week: 3 }] });
  expect(read!.notes[0]!.people.find(({ name }) => name === "Bo")!.standup.note).toMatchObject({ did: "Search" });
  for (const other of [[], [{ semesterId: `${SEMESTER}-other`, track: "WEB_DEV" as const }]]) expect(await loadSprintToRead(db, other, staff, owls!.id, { sprint: null, week: 4 }, at(12))).toBeNull();
  // A team without a project plans nothing here.
  await db.team.update({ where: { id: owls!.id }, data: { noProject: true, project: "", projectUrl: null, repoUrl: null } });
  expect(await own("Bo", null)).toEqual([]);
  expect(await loadSprintToRead(db, places, staff, owls!.id, { sprint: null, week: 4 }, at(12))).toBeNull();
});
