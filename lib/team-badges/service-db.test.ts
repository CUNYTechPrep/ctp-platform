// Team badges, against the local Postgres (DATABASE_URL): when a team gets one, who opens which page, and what teammates see.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { readProblemFolders } from "../../scripts/homework/read-folder";
import { changeBadge } from "../badges/service";
import { createNodeClient } from "../db-node";
import { teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { loadHomeworkViewer } from "../homework/access";
import { NO_CLAIMS } from "../homework/entry";
import { importProblems } from "../homework/import";
import { parseProblems } from "../homework/problem-files";
import { publishVersion } from "../homework/publish";
import { saveSections, sectionsSchema } from "../homework/sections";
import { boardPlaces, isOnTeam } from "./access";
import { loadTeamRoles, pickRole } from "./roles";
import { loadBoard, loadOwnTeams } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `team-badges-${RUN}`;
const day = (date: string) => new Date(`${date}T20:00:00Z`);
const CLASSES = ["2093-03-06", "2093-03-13", "2093-03-20", "2093-03-27", "2093-04-03", "2093-04-10", "2093-04-17"].map((date, index) => ({ week: index + 1, startsAt: day(date).toISOString() }));
/** Week 2 is running, and Week 1 is due. */
const now = day("2093-03-15");
const ids: Record<string, string> = {};
let [cohortId, owls, foxes]: string[] = [];
let items: { id: string; week: number; versions: { id: string }[] }[] = [];

const as = (name: string) => ({ userId: ids[name]!, roles: ["FELLOW" as const], dropped: false });
const mine = async (name: string, at = now) => (await loadOwnTeams(db, as(name), at))[0];
const doneBy = async (name: string, at = now) => Object.fromEntries((await mine(name, at))!.people.map((person) => [person.name.split(" ")[0], person.done]));
const viewer = (name: string) => loadHomeworkViewer(db, { id: ids[name]!, githubLogin: null }, now);
const places = async (name: string, staff = false) => (await boardPlaces(db, await viewer(name), staff, now)).filter(({ semesterId }) => semesterId.startsWith(COHORT));
const board = async (asked: number | null = null, at = now) => loadBoard(db, (await places("Ana"))[0]!, { userId: ids.Ana!, asked, now: at });
const turnIn = (name: string, week: number, submittedAt = day("2093-03-12")) => {
  const item = items.find((one) => one.week === week)!;
  return db.submission.create({ data: { userId: ids[name]!, itemId: item.id, versionId: item.versions[0]!.id, status: "SUBMITTED", claims: NO_CLAIMS, submittedAt } });
};
const badges = async (teamId: string) => (await db.teamBadge.findMany({ where: { teamId }, orderBy: [{ week: "asc" }, { badge: "asc" }] })).map(({ badge, week }) => `${badge} ${week}`);

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2092-09-01", SPRING: "2093-01-25" }) } })).id;
  const make = async (name: string, track: "WEB_DEV" | "DATA_SCIENCE" | null, more = {}) => {
    const user = await db.user.create({ data: { name: `${name} ${RUN}`, email: `${name}-${RUN}@ctp-test.example`, githubLogin: `${name.toLowerCase()}-${RUN}`, emailVerified: true, role: "FELLOW", ...more } });
    ids[name] = user.id;
    if (track) await db.cohortMembership.create({ data: { userId: user.id, cohortId: cohortId!, role: "FELLOW", ...withTracks(COHORT, { SPRING: track }) } });
  };
  for (const name of ["Ana", "Bo", "Cy"]) await make(name, "WEB_DEV");
  await make("Dee", "DATA_SCIENCE");
  await make("Helper", null, { ...teaches("TA"), role: "MENTOR" });
  await make("Mentor", null, { role: "MENTOR" });
  const member = (name: string, role = "FELLOW") => ({ github: `${name.toLowerCase()}-${RUN}`, role });
  expect(await saveSections(db, sectionsSchema.parse({ semester: COHORT, sections: [{ name: "Friday", slug: "friday", classes: CLASSES, members: [member("Ana"), member("Bo"), member("Cy"), member("Helper", "TA")] }] }), { now })).toMatchObject({ ok: true });
  for (const [name, userId] of Object.entries(ids)) await db.sectionMember.updateMany({ where: { githubLogin: `${name.toLowerCase()}-${RUN}` }, data: { userId } });
  const parsed = parseProblems(readProblemFolders(fileURLToPath(new URL("../../examples/homework", import.meta.url))).map(({ folder, files }) => ({ folder: folder.replace("spring-2027", COHORT), files })));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  const entries = await importProblems(db, parsed.problems.filter(({ kind }) => kind === "ENTRY"));
  if (!entries.ok) throw new Error(entries.errors.join("\n"));
  for (const { versionId } of entries.problems) await publishVersion(db, versionId, null);
  items = await db.homeworkItem.findMany({ where: { cohortId }, orderBy: { week: "asc" }, select: { id: true, week: true, versions: { select: { id: true } } } });
  expect(items.map(({ week }) => week)).toEqual([1, 2]);
}, 60_000);

beforeEach(async () => {
  await db.team.deleteMany({ where: { cohortId } });
  await db.submission.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  await db.excuseRequest.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  const make = async (name: string, people: string[]) => (await db.team.create({ data: { cohortId: cohortId!, semesterId: `${COHORT}:spring`, track: "WEB_DEV", name, members: { create: people.map((person) => ({ userId: ids[person]!, joinedAt: day("2093-03-01") })) } } })).id;
  owls = await make("Owls", ["Ana", "Bo"]);
  foxes = await make("Foxes", ["Cy"]);
});
afterAll(async () => {
  await db.submission.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

it("gives a team the badge of a week once everyone is done, also late or excused", async () => {
  await turnIn("Ana", 1);
  await board();
  expect(await badges(owls!)).toEqual([]);
  // Asking isn't enough.
  const ask = await db.excuseRequest.create({ data: { itemId: items[0]!.id, userId: ids.Bo!, reason: "A private reason" } });
  await board();
  expect(await badges(owls!)).toEqual([]);
  await db.excuseRequest.update({ where: { id: ask.id }, data: { status: "APPROVED" } });
  await turnIn("Cy", 1, day("2093-03-14"));
  await Promise.all([board(), board()]);
  // Cy is alone on the other team, so a badge would only say whether Cy is done.
  expect([await badges(owls!), await badges(foxes!)]).toEqual([["HOMEWORK 1"], []]);
});

it("counts only a week when at least two people of the team had homework", async () => {
  await turnIn("Cy", 1);
  // Someone without a section has no homework.
  await db.teamMember.create({ data: { teamId: foxes!, userId: ids.Mentor!, joinedAt: day("2093-03-01") } });
  await board();
  expect(await badges(foxes!)).toEqual([]);
  await db.teamMember.updateMany({ where: { teamId: owls!, userId: ids.Bo! }, data: { teamId: foxes! } });
  await turnIn("Bo", 1);
  await board();
  expect(await badges(foxes!)).toEqual(["HOMEWORK 1"]);
});

it("counts who was on the team that week, and keeps the badge", async () => {
  await turnIn("Ana", 1);
  await db.teamMember.updateMany({ where: { teamId: owls!, userId: ids.Bo! }, data: { leftAt: day("2093-03-14") } });
  await board();
  expect(await badges(owls!)).toEqual([]);
  await turnIn("Bo", 1);
  await db.teamMember.create({ data: { teamId: owls!, userId: ids.Cy!, joinedAt: day("2093-03-14") } });
  await board();
  expect(await badges(owls!)).toEqual(["HOMEWORK 1"]);
  await db.submission.deleteMany({ where: { userId: ids.Bo! } });
  expect((await mine("Ana"))!.badges).toEqual([{ badge: "HOMEWORK", week: 1 }]);
});

it("has none for a team where nobody has homework", async () => {
  await db.teamMember.deleteMany({ where: { teamId: foxes! } });
  await board();
  expect(await badges(foxes!)).toEqual([]);
});

it("gives a team without a project its homework badges, and no roles", async () => {
  await db.team.update({ where: { id: owls! }, data: { noProject: true, project: "", projectUrl: null, repoUrl: null } });
  await turnIn("Ana", 1);
  await turnIn("Bo", 1);
  const [team] = (await board()).teams.filter(({ id }) => id === owls);
  expect(team).toMatchObject({ noProject: true, badges: [{ badge: "HOMEWORK", week: 1 }] });
  expect(await mine("Ana")).toMatchObject({ noProject: true, onGitHub: false, milestone: null });
  expect(await loadTeamRoles(db, ids.Ana!, now)).toEqual([]);
  expect(await pickRole(db, { actorId: ids.Ana!, teamId: owls!, sprint: 1, role: "TPM", member: null, seen: null }, now)).toMatchObject({ ok: false, status: 404 });
});

it("counts an Interview Prep Task only for a team without a project", async () => {
  const task = await db.homeworkItem.create({ data: { cohortId: cohortId!, semesterId: `${COHORT}:spring`, track: "WEB_DEV", week: 1, position: 90, slug: "task", kind: "REPO", interviewPrep: true, sheetHeading: "task", versions: { create: { number: 1, title: "task", prompt: "Say it", contentHash: "task", publishedAt: day("2093-03-01") } } }, include: { versions: true } });
  try {
    await turnIn("Ana", 1);
    await turnIn("Bo", 1);
    await db.team.update({ where: { id: owls! }, data: { noProject: true } });
    await board();
    expect(await badges(owls!)).toEqual([]);
    // With a project, not doing it takes nothing away.
    await db.team.update({ where: { id: owls! }, data: { noProject: false } });
    await board();
    expect(await badges(owls!)).toEqual(["HOMEWORK 1"]);
    await db.teamBadge.deleteMany({ where: { teamId: owls! } });
    // And doing it gives nothing for homework that's missing.
    await db.submission.deleteMany({ where: { userId: ids.Bo!, itemId: { not: task.id } } });
    await db.submission.create({ data: { userId: ids.Bo!, itemId: task.id, versionId: task.versions[0]!.id, status: "SUBMITTED", submittedAt: day("2093-03-12") } });
    await board();
    expect(await badges(owls!)).toEqual([]);
  } finally {
    await db.submission.deleteMany({ where: { itemId: task.id } });
    await db.homeworkItem.delete({ where: { id: task.id } });
  }
});

it("goes by a task's own date when someone joins a team without a project after it", async () => {
  const section = await db.section.findFirstOrThrow({ where: { cohortId, slug: "friday" }, select: { id: true } });
  const task = await db.homeworkItem.create({ data: { cohortId: cohortId!, semesterId: `${COHORT}:spring`, track: "WEB_DEV", week: 1, position: 90, slug: "dated", kind: "REPO", interviewPrep: true, sheetHeading: "dated", versions: { create: { number: 1, title: "dated", prompt: "Say it", contentHash: "dated", publishedAt: day("2093-03-01") } } } });
  try {
    await turnIn("Ana", 1);
    await turnIn("Bo", 1);
    await db.team.update({ where: { id: owls! }, data: { noProject: true, members: { updateMany: { where: {}, data: { joinedAt: day("2093-03-11") } } } } });
    // It's due at the next class, on March 13, so it's theirs to do.
    await board();
    expect(await badges(owls!)).toEqual([]);
    await db.projectDates.create({ data: { itemId: task.id, sectionId: section.id, pitchesDueAt: day("2093-03-09"), votesDueAt: day("2093-03-10") } });
    await board();
    expect(await badges(owls!)).toEqual(["HOMEWORK 1"]);
  } finally {
    await db.homeworkItem.delete({ where: { id: task.id } });
  }
});

it("tells teammates only who is done with this week", async () => {
  await db.excuseRequest.create({ data: { itemId: items[1]!.id, userId: ids.Bo!, reason: "A private reason", status: "APPROVED" } });
  expect(await doneBy("Ana")).toEqual({ Ana: false, Bo: true });
  const page = (await mine("Ana"))!;
  expect(page.week).toBe(2);
  expect(Object.keys(page.people[0]!).sort()).toEqual(["done", "image", "name", "profile", "roles", "you"]);
  expect(JSON.stringify([page, await board()])).not.toMatch(/excuse|private reason|late|email|@/i);
  // Nothing of an earlier week.
  expect(JSON.stringify(page.people)).not.toContain("week");
});

it("opens a team only for who's on it now", async () => {
  expect((await mine("Ana"))!.name).toBe("Owls");
  await db.teamMember.updateMany({ where: { teamId: owls!, userId: ids.Bo! }, data: { leftAt: now } });
  expect([await mine("Bo"), await mine("Dee"), await isOnTeam(db, ids.Bo!, now), await isOnTeam(db, ids.Ana!, now)]).toEqual([undefined, undefined, false, true]);
  await db.cohortMembership.updateMany({ where: { userId: ids.Ana!, cohortId }, data: { droppedAt: now } });
  try {
    expect([await mine("Ana"), await isOnTeam(db, ids.Ana!, now), await places("Ana")]).toEqual([undefined, false, []]);
  } finally {
    await db.cohortMembership.updateMany({ where: { userId: ids.Ana!, cohortId }, data: { droppedAt: null } });
  }
});

it("opens the board for the track's fellows, its TAs and instructors, and staff", async () => {
  for (const name of ["Ana", "Helper"]) expect((await places(name)).map((place) => place.name), name).toEqual([`${COHORT}, Spring, Web dev`]);
  for (const name of ["Dee", "Mentor"]) expect(await places(name), name).toEqual([]);
  expect(await places("Mentor", true)).toHaveLength(1);
  // Nobody after the cohort is over.
  await db.cohort.update({ where: { id: cohortId! }, data: { endsOn: new Date("2093-03-01") } });
  try {
    expect(await places("Ana")).toEqual([]);
  } finally {
    await db.cohort.update({ where: { id: cohortId! }, data: { endsOn: null } });
  }
});

const roles = async (name: string, at = now) => (await loadTeamRoles(db, ids[name]!, at))[0];
const memberOf = async (name: string, teamId = owls!) => (await db.teamMember.findFirstOrThrow({ where: { teamId, userId: ids[name]! } })).id;
const pick = (name: string, more: { member?: string | null; seen?: string | null; sprint?: number; role?: string; teamId?: string }, at = now) => pickRole(db, { actorId: ids[name]!, teamId: owls!, sprint: 1, role: "TPM", member: null, seen: null, ...more }, at);

it("lets the people on a team pick who has a role, and nobody else", async () => {
  const [ana, bo] = [await memberOf("Ana"), await memberOf("Bo")];
  expect(await pick("Ana", { member: bo })).toEqual({ ok: true });
  expect((await roles("Bo"))!.sprints.map(({ sprint, weeks, is, holders }) => [sprint, weeks, is, holders])).toEqual([[1, [3, 4], "now", { TPM: { member: bo, name: `Bo ${RUN}` } }], [2, [5, 6], "ahead", {}], [3, [7, 8], "ahead", {}], [4, [9, 10], "ahead", {}], [5, [11, 12, 13], "ahead", {}]]);
  // Someone of another track, a TA and a mentor have no page, and can't pick for a team by its id.
  for (const name of ["Dee", "Helper", "Mentor"]) expect([await roles(name), await pick(name, { member: ana, seen: bo })], name).toMatchObject([undefined, { ok: false, status: 404 }]);
  // Only someone on this team, for a role and a sprint that there are.
  expect(await pick("Ana", { sprint: 2, member: "someone" })).toMatchObject({ ok: false, status: 409 });
  for (const wrong of [{ sprint: 6 }, { role: "BOSS" }]) expect(await pick("Ana", { member: ana, ...wrong })).toMatchObject({ ok: false, status: 404 });
  // The team's own page says who has which role now.
  expect((await mine("Ana"))!.people.map(({ name, roles: has }) => [name.split(" ")[0], has])).toContainEqual(["Bo", ["TPM"]]);
  // A team that plans somewhere else has no roles here.
  await db.team.update({ where: { id: owls! }, data: { plansHere: false } });
  expect(await mine("Ana")).toMatchObject({ people: expect.not.arrayContaining([expect.objectContaining({ roles: ["TPM"] })]) });
  await db.team.update({ where: { id: owls! }, data: { plansHere: true } });
  // The page has no account ids and no email.
  expect(JSON.stringify(await roles("Ana"))).not.toMatch(new RegExp(`@|${ids.Ana}|${ids.Bo}`));
});

it("never writes over a pick that someone hasn't seen", async () => {
  const [ana, bo] = [await memberOf("Ana"), await memberOf("Bo")];
  const both = await Promise.all([pick("Ana", { member: ana }), pick("Bo", { member: bo })]);
  expect(both.map(({ ok }) => ok).sort()).toEqual([false, true]);
  const has = (await roles("Ana"))!.sprints[0]!.holders.TPM!.member;
  expect(await pick("Ana", { member: null, seen: has })).toEqual({ ok: true });
  expect((await roles("Ana"))!.sprints[0]!.holders).toEqual({});
  const log = await db.auditLog.findMany({ where: { actorId: { in: [ids.Ana!, ids.Bo!] }, action: { startsWith: "team.role" } }, orderBy: { createdAt: "desc" }, take: 2, select: { action: true, metadata: true, scopes: true } });
  const { cohortId } = await db.team.findUniqueOrThrow({ where: { id: owls }, select: { cohortId: true } });
  // The staff of the track and of the cohort read it, and not only Admins.
  expect(log).toEqual(["team.role_cleared", "team.role_picked"].map((action) => ({ action, metadata: { teamId: owls, team: "Owls", cohortId, term: "SPRING", track: "WEB_DEV", role: "TPM", sprint: 1 }, scopes: ["cohorts", `cohort:${cohortId}`, "track:WEB_DEV"] })));
});

it("keeps a pick once the sprint is over, and takes one that was missing", async () => {
  const [ana, bo] = [await memberOf("Ana"), await memberOf("Bo")];
  await pick("Ana", { member: ana });
  const over = day("2093-03-28");
  expect((await roles("Ana", over))!.sprints.map(({ is }) => is)).toEqual(["over", "now", "ahead", "ahead", "ahead"]);
  expect(await pick("Ana", { member: bo, seen: ana }, over)).toMatchObject({ ok: false, status: 409, message: "That sprint is over, so who had the role stays." });
  expect(await pick("Ana", { role: "DEVOPS", member: bo }, over)).toEqual({ ok: true });
});

it("says who had a role after they left, and lets the team pick again", async () => {
  const [ana, bo] = [await memberOf("Ana"), await memberOf("Bo")];
  await pick("Ana", { member: bo });
  await db.teamMember.update({ where: { id: bo }, data: { leftAt: now } });
  expect((await roles("Ana"))!).toMatchObject({ people: [{ member: ana, you: true }], sprints: [{ holders: { TPM: { member: null, name: `Bo ${RUN}` } } }, {}, {}, {}, {}] });
  expect(await pick("Bo", { member: ana, seen: "left" })).toMatchObject({ ok: false, status: 404 });
  expect(await pick("Ana", { member: ana, seen: "left" })).toEqual({ ok: true });
});

it("shows the newest sprint with badges, or the one that's asked for, with every team from A to Z", async () => {
  expect(await board()).toMatchObject({ sprints: [], sprint: 0, together: [], teams: [{ name: "Foxes", yours: false }, { name: "Owls", yours: true }] });
  await db.teamBadge.createMany({ data: [{ teamId: owls!, badge: "HOMEWORK", week: 3 }, { teamId: owls!, badge: "MILESTONE", week: 3 }, { teamId: foxes!, badge: "HOMEWORK", week: 4 }] });
  // Sprint 2 is running and has none yet.
  const at = day("2093-04-04");
  expect(await board(null, at)).toMatchObject({ sprints: [1, 2], sprint: 1, running: false, teams: [{ name: "Foxes", badges: [{ week: 4 }] }, { name: "Owls", badges: [{ week: 3 }, { week: 3 }] }] });
  // Only badges of that sprint, and nothing about a team that has none.
  expect(await board(2, at)).toMatchObject({ sprint: 2, running: true, together: [], teams: [{ name: "Foxes", badges: [] }, { name: "Owls", badges: [] }] });
  expect(await board(9, at)).toMatchObject({ sprint: 1 });
});

it("counts homework for the class once it's due, also when a team is done early", async () => {
  const task = await db.homeworkItem.create({ data: { cohortId: cohortId!, semesterId: `${COHORT}:spring`, track: "WEB_DEV", week: 3, position: 90, slug: "early", kind: "REPO", interviewPrep: true, sheetHeading: "early", versions: { create: { number: 1, title: "early", prompt: "Say it", contentHash: "early", publishedAt: day("2093-03-01") } } }, select: { id: true, versions: { select: { id: true } } } });
  try {
    await db.team.update({ where: { id: owls! }, data: { noProject: true } });
    for (const name of ["Ana", "Bo"]) await db.submission.create({ data: { userId: ids[name]!, itemId: task.id, versionId: task.versions[0]!.id, status: "SUBMITTED", claims: NO_CLAIMS, submittedAt: day("2093-03-21") } });
    // It's due at the next class, on March 27. The badge is there already.
    expect((await board(1, day("2093-03-22"))).together).toEqual([]);
    expect(await badges(owls!)).toEqual(["HOMEWORK 3"]);
    expect((await board(1, day("2093-03-28"))).together).toEqual([{ kind: "HOMEWORK", done: 1, of: 1 }]);
  } finally {
    await db.submission.deleteMany({ where: { itemId: task.id } });
    await db.homeworkItem.delete({ where: { id: task.id } });
  }
});

it("has a line for an app that three teams build, and none for teams that help each other", async () => {
  const at = { cohortId: cohortId!, semesterId: `${COHORT}:spring` };
  const third = await db.team.create({ data: { ...at, track: "WEB_DEV", name: "Larks" } });
  const ids = [owls!, foxes!, third.id];
  const link = (name: string, kind: "APP" | "HELP") => db.sharedProject.create({ data: { ...at, name, about: "One map", kind, teams: { create: ids.map((teamId) => ({ teamId, app: kind === "APP" ? true : null })) } } });
  try {
    await db.teamBadge.createMany({ data: ids.map((teamId) => ({ teamId, badge: "MILESTONE", week: 3 })) });
    await link("Buddies", "HELP");
    expect((await board(1, day("2093-04-04"))).apps).toEqual([]);
    await link("Campus", "APP");
    const { apps } = await board(1, day("2093-04-04"));
    expect(apps).toEqual([{ name: "Campus", done: 3, of: 3 }]);
  } finally {
    await db.sharedProject.deleteMany({ where: at });
    await db.team.delete({ where: { id: third.id } });
  }
});

it("counts for the class only teams that planned something for a week whose class started", async () => {
  const [repoId, fullName] = [`${Date.now()}`, `example-${RUN}/owls`];
  await db.team.update({ where: { id: owls! }, data: { repoUrl: `https://github.com/${fullName}` } });
  const changedAt = day("2093-03-18");
  const issue = (number: number, milestone: number, closedAt: Date | null) => ({ number, changedAt, pull: false, title: `Feature ${number}`, labels: ["type: feature"], milestone, openedAt: day("2093-03-14"), closedAt });
  await db.gitHubRepo.create({ data: { id: repoId, installationId: repoId, fullName, milestones: { create: [{ number: 1, week: 3, issues: 1, changedAt }, { number: 2, week: 4, issues: 1, changedAt }] }, issues: { create: [issue(1, 1, day("2093-03-18")), issue(2, 2, null)] } } });
  try {
    // Week 4 is still ahead. Foxes have no repo, so they're in neither number.
    expect((await board(1, day("2093-03-22"))).together).toEqual([{ kind: "MILESTONE", done: 1, of: 1 }]);
    // Its class started and the feature is open.
    expect((await board(1, day("2093-03-30"))).together).toEqual([]);
    expect(await mine("Ana")).toMatchObject({ onGitHub: true });
  } finally {
    await db.gitHubRepo.delete({ where: { id: repoId } });
  }
});

it("lists who moved up only when they show it, with a profile that members can open", async () => {
  const at = day("2093-03-30");
  const up = async (sprint = 1) => (await board(sprint, at)).movedUp.map(({ name, level }) => [name.split(" ")[0], level]);
  await db.teamBadge.create({ data: { teamId: owls!, badge: "HOMEWORK", week: 3 } });
  await db.badge.create({ data: { userId: ids.Ana!, kind: "LEVEL", level: 2, levelAt: day("2093-03-28") } });
  await db.profile.create({ data: { userId: ids.Ana!, visibility: "PLATFORM" } });
  const set = (data: object) => db.badge.updateMany({ where: { userId: ids.Ana! }, data });
  expect(await up()).toEqual([]);
  await set({ shown: true });
  expect(await up()).toEqual([["Ana", "FE2"]]);
  // It names nobody's team, because a name without one would say who has no project.
  const same = (await board(1, at)).movedUp;
  expect(JSON.stringify(same)).not.toContain("Owls");
  await db.team.update({ where: { id: owls! }, data: { noProject: true, project: "", projectUrl: null, repoUrl: null } });
  expect((await board(1, at)).movedUp).toEqual(same);
  await db.team.update({ where: { id: owls! }, data: { noProject: false } });
  await db.profile.update({ where: { userId: ids.Ana! }, data: { visibility: "PRIVATE" } });
  expect(await up()).toEqual([]);
  await db.profile.update({ where: { userId: ids.Ana! }, data: { visibility: "PUBLIC" } });
  for (const levelAt of [null, day("2093-03-26"), day("2093-04-11")]) {
    await set({ levelAt });
    expect(await up()).toEqual([]);
  }
});

it("leaves out of moved up whoever was dropped from the cohort, also when another role keeps their profile open", async () => {
  const names = async () => (await board(1, day("2093-03-30"))).movedUp.map(({ name }) => name.split(" ")[0]);
  await db.badge.create({ data: { userId: ids.Bo!, kind: "LEVEL", level: 2, levelAt: day("2093-03-28"), shown: true } });
  await db.profile.create({ data: { userId: ids.Bo!, visibility: "PUBLIC" } });
  await db.user.update({ where: { id: ids.Bo! }, data: { role: "ALUMNI" } });
  const drop = (droppedAt: Date | null) => db.cohortMembership.updateMany({ where: { userId: ids.Bo!, cohortId }, data: { droppedAt } });
  try {
    expect(await names()).toContain("Bo");
    await drop(now);
    expect(await names()).not.toContain("Bo");
  } finally {
    await drop(null);
    await db.user.update({ where: { id: ids.Bo! }, data: { role: "FELLOW" } });
  }
});

it("writes down when a level went up, and forgets it when it goes down", async () => {
  const change = (from: 1 | 2 | 3, to: 1 | 2 | 3) => changeBadge(db, { actorId: ids.Mentor!, userId: ids.Cy!, change: { kind: "LEVEL", from, to } });
  const at = async () => (await db.badge.findFirst({ where: { userId: ids.Cy!, kind: "LEVEL" }, select: { levelAt: true } }))?.levelAt ?? null;
  await change(1, 2);
  await change(2, 3);
  expect(await at()).toBeInstanceOf(Date);
  await change(3, 2);
  expect(await at()).toBeNull();
});
