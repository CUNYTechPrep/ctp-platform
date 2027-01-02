// Planning, looking back on and closing a sprint, against the local Postgres (DATABASE_URL): who may do it and when, and what closing leaves alone.

import "dotenv/config";
import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import type { Tx } from "../auth/store";
import { createNodeClient } from "../db-node";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import type { HomeworkViewer } from "../homework/access";
import { sprintPlaces } from "../team-badges/access";
import { kindOf } from "../team-badges/milestones";
import { loadTeamRoles, pickRole, sprintsNow } from "../team-badges/roles";
import { NO_STANDUP } from "../standup/notes";
import { loadStandups, loadTeamStandups, saveStandup } from "../standup/service";
import { allOf, featuresOf, type SprintPart } from "./sprint";
import { closeSprint, loadAnySprint, loadOwnSprints, loadSprintToRead, reopenSprint, saveNorthStar, saveSprintText, startSprint } from "./sprints";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `sprints-${RUN}`;
const SEMESTER = `${COHORT}:spring`;
const REPO = `made-up-sprints-${RUN}`;
const ids: Record<string, string> = {};
let [cohortId, sectionId, teamId] = ["", "", ""];
/** Classes on Fridays at 20:00, from Week 2 on March 5. Sprint 1 is Weeks 3 and 4, and Sprint 2 is Weeks 5 and 6. */
const at = (day: number, hour = 20) => new Date(Date.UTC(2094, 2, day, hour));
const [PLANNING, LAST_CLASS] = [at(8), at(19)];
const STAFF = { id: "staff", roles: ["STAFF" as const], staffRoles: ["WEB_DEV" as const], extraPermissions: [] };
const OTHER_STAFF = { ...STAFF, staffRoles: ["DATA_SCIENCE" as const] };
const PLACE = [{ semesterId: SEMESTER, track: "WEB_DEV" as const }];

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } })).id;
  for (const name of ["Ana", "Bo", "Out", "Cy", "Di", "Staff"]) {
    ids[name] = (await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, role: name === "Staff" ? "STAFF" : "FELLOW", accounts: { create: { providerId: "github", accountId: `${name}-${randomInt(1e9)}` } } } })).id;
    if (name !== "Staff") await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
  }
  sectionId = (await db.section.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: [2, 3, 4, 5, 6].map((week) => ({ week, startsAt: at(5 + (week - 2) * 7) })) } } })).id;
});
beforeEach(async () => {
  await db.team.deleteMany({ where: { cohortId } });
  await db.gitHubRepo.deleteMany({ where: { id: REPO } });
  teamId = (await db.team.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "Owls", sectionId, repoUrl: `https://github.com/${REPO}/map`, roles: { create: { sprint: 1, role: "TPM", userId: ids.Ana! } }, members: { create: ["Ana", "Bo"].map((name) => ({ userId: ids[name]!, joinedAt: at(1) })) } } })).id;
});
afterAll(async () => {
  await db.gitHubRepo.deleteMany({ where: { id: REPO } });
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

const page = async (who: string, now = PLANNING, sprint: number | null = null) => (await loadOwnSprints(db, ids[who]!, { sprint, week: null }, now))[0];
const save = (who: string, part: SprintPart, first: string, { sprint = 1, seen = null as string | null, standIn = false, now = PLANNING } = {}) =>
  saveSprintText(db, { actorId: ids[who]!, teamId, sprint, seen, standIn, ...(part === "plan" ? { part, text: { goal: first, away: "", waitsOn: "" } } : { part, text: { wentWell: first, change: "", tryNext: first } }) }, now);
const close = (who: string, { sprint = 1, standIn = false, now = LAST_CLASS } = {}) => closeSprint(db, { actorId: ids[who]!, teamId, sprint, standIn }, now);
const memberOf = async (name: string) => (await db.teamMember.findFirstOrThrow({ where: { teamId, userId: ids[name]! } })).id;
/** Who has TPM, DevOps, Security and Platform, or "-" for nobody. */
async function fill(sprint: number, names: string[]) {
  await db.teamRole.deleteMany({ where: { teamId, sprint } });
  await db.teamRole.createMany({ data: ["TPM", "DEVOPS", "SECURITY", "PLATFORM"].flatMap((role, index) => (names[index] === "-" ? [] : [{ teamId, sprint, role, userId: ids[names[index]!]!, pickedAt: at(7) }])) });
}
/** Two features for the sprint, one from before and one without a week. */
async function withRepo() {
  await db.gitHubRepo.create({ data: { id: REPO, installationId: "1", fullName: `${REPO}/map`, milestones: { create: [2, 3, 4].map((week) => ({ number: week, week, issues: 1, changedAt: at(1) })) } } });
  const issue = (number: number, milestone: number | null, assigneeIds: string[] = [], closedAt: Date | null = null) => ({ repoId: REPO, pull: false, changedAt: at(1), number, title: `Feature ${number}`, labels: ["type: feature"], milestone, assigneeIds, closedAt });
  await db.gitHubIssue.createMany({ data: [issue(1, 2), issue(2, 3, ["7"], at(10)), issue(3, 4), issue(4, null)] });
}

it("lets the TPM write, and someone else once they say the TPM isn't there", async () => {
  expect(await save("Ana", "plan", "Search works")).toEqual({ ok: true });
  expect(await page("Bo")).toMatchObject({ sprint: 1, weeks: [3, 4], stage: "plan", canStart: true, tpm: { name: "Ana", you: false }, plan: { text: { goal: "Search works" }, by: "Ana" }, open: { plan: true, retro: false } });
  const seen = PLANNING.toISOString();
  expect(await save("Bo", "plan", "Mine", { seen })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("TPM") });
  expect(await save("Bo", "plan", "Search and map", { seen, standIn: true, now: at(9) })).toEqual({ ok: true });
  expect((await page("Ana"))!.plan).toMatchObject({ text: { goal: "Search and map" }, by: "Bo" });
  // Nobody was picked for the next one, so anyone can, from an hour before the class where it starts.
  expect(await save("Bo", "plan", "Photos", { sprint: 2, now: at(19, 19) })).toEqual({ ok: true });
});

it("doesn't save over what someone else wrote meanwhile, and takes an empty one away", async () => {
  await save("Ana", "plan", "Search");
  expect(await save("Ana", "plan", "Older page")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Someone else changed this") });
  const both = await Promise.all(["One", "Two"].map((goal, i) => save("Ana", "plan", goal, { seen: PLANNING.toISOString(), now: at(9, i) })));
  expect(both.filter(({ ok }) => ok)).toHaveLength(1);
  expect(await save("Ana", "plan", "", { seen: (await page("Ana"))!.plan!.at })).toEqual({ ok: true });
  expect((await page("Ana"))!.plan).toBeNull();
});

it("waits for the lock of an account without holding the team's", async () => {
  let saving: ReturnType<typeof save> | undefined;
  await db.$transaction(async (tx) => {
    // Like removing the account: first its own lock, and then what it wrote for the team.
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${ids.Ana!} FOR UPDATE`;
    saving = save("Ana", "plan", "Search");
    await expect.poll(async () => (await db.$queryRaw<{ waits: bigint }[]>`SELECT count(*) AS waits FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%FOR SHARE%'`)[0]!.waits > 0n).toBe(true);
    await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "id" = ${teamId} FOR UPDATE NOWAIT`;
  });
  expect(await saving).toEqual({ ok: true });
});

it("opens each part at its time", async () => {
  // A team plans one sprint at a time.
  for (const [sprint, now] of [[2, PLANNING], [2, at(19, 18)], [3, LAST_CLASS]] as const) expect(await save("Bo", "plan", "Later", { sprint, now })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Backlog") });
  expect(await save("Ana", "plan", "No such", { sprint: 9 })).toMatchObject({ ok: false, status: 404 });
  expect(await save("Ana", "retro", "Early", { now: at(19, 18) })).toMatchObject({ ok: false, status: 409 });
  expect(await close("Ana", { now: at(19, 18) })).toMatchObject({ ok: false, status: 409 });
  expect(await save("Ana", "retro", "Small pull requests", { now: at(19, 19) })).toEqual({ ok: true });
  // The plan stays as it was once the sprint is over, and nobody has to close it for that.
  expect(await save("Ana", "plan", "After", { now: LAST_CLASS })).toMatchObject({ ok: false, status: 409 });
  expect(await page("Ana", at(22))).toMatchObject({ sprint: 2, stage: "plan", tryNow: "Small pull requests", sprints: [1, 2], later: [{ sprint: 3 }, { sprint: 4 }, { sprint: 5 }], coming: null });
  // On the day of the last class it's still about that sprint, and the retro can come later too.
  expect(await page("Ana", at(19, 23))).toMatchObject({ sprint: 1, stage: "progress", over: true, open: { plan: false, retro: true } });
  expect(await save("Bo", "retro", "Later", { seen: at(19, 19).toISOString(), standIn: true, now: at(25) })).toEqual({ ok: true });
});

it("says which sprint is on, and which one the team can plan", async () => {
  const opens = async (now: Date, sprint: number | null = null) => (await page("Ana", now, sprint))!.opens;
  expect([await opens(PLANNING), await opens(PLANNING, 2)]).toEqual([{ now: 1, plan: 1 }, { now: 1, plan: 1 }]);
  // In its last class a sprint is still on, and they plan the next one.
  expect([await opens(at(19, 23)), await opens(at(22)), await opens(at(22), 1)]).toEqual([{ now: 1, plan: 2 }, { now: 2, plan: 2 }, { now: 2, plan: 2 }]);
  // Finishing it on that day leads on to the next one.
  expect(await close("Ana")).toEqual({ ok: true });
  expect(await opens(at(19, 23))).toEqual({ now: 2, plan: 2 });
});

it("plans nothing anymore once every sprint is over, not even one that nobody finished", async () => {
  const { id } = await db.section.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "To the end", slug: "to-the-end", classSessions: { create: Array.from({ length: 12 }, (_, week) => ({ week: week + 2, startsAt: at(5 + week * 7) })) } }, select: { id: true } });
  await db.team.update({ where: { id: teamId }, data: { sectionId: id } });
  // It has Weeks 11 and 12, and nothing is planned for the class of Week 13.
  expect(await save("Bo", "plan", "The last one", { sprint: 5, now: at(75, 19) })).toEqual({ ok: true });
  for (const now of [at(75), at(84)]) for (const [who, sprint, seen] of [["Ana", 1, null], ["Bo", 2, null], ["Bo", 5, at(75, 19).toISOString()]] as const) expect(await save(who, "plan", "After all", { sprint, seen, now })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("over") });
  expect(await page("Ana", at(84), 1)).toMatchObject({ sprint: 1, over: true, open: { plan: false, retro: true }, opens: { now: null, plan: null } });
  // The retro of the last one is homework, so there's none to write here and none to miss.
  expect([await page("Ana", at(84), 1), await page("Ana", at(84), 5)].map((one) => [one!.hasRetro, one!.before.some((line) => line.includes("retro"))])).toEqual([[true, true], [false, false]]);
  expect(await save("Bo", "retro", "Anyway", { sprint: 5, now: at(75) })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("homework") });
  expect(await close("Bo", { sprint: 5, now: at(75) })).toEqual({ ok: true });
  await db.section.delete({ where: { id } });
});

it("shows a sprint that nobody plans yet with what was written before, and its features in the Backlog", async () => {
  await withRepo();
  await db.gitHubMilestone.create({ data: { repoId: REPO, number: 5, week: 5, issues: 1, changedAt: at(1) } });
  await db.gitHubIssue.create({ data: { repoId: REPO, number: 5, pull: false, title: "Feature 5", labels: ["type: feature"], milestone: 5, assigneeIds: [], changedAt: at(1) } });
  await db.teamSprint.create({ data: { teamId, sprint: 2, goal: "Photos", plannedById: ids.Ana!, plannedAt: at(1) } });
  expect(await page("Ana")).toMatchObject({ sprint: 1, sprints: [1], later: [{ sprint: 2, written: true }, { sprint: 3, written: false }, {}, {}], coming: null, work: { backlog: [{ number: 1 }, { number: 5 }, { number: 4 }] } });
  expect(await page("Ana", PLANNING, 2)).toMatchObject({ sprint: 2, stage: "plan", sprints: [1, 2], coming: { opens: LAST_CLASS }, open: { plan: false }, plan: { text: { goal: "Photos" }, by: "Ana" }, nudge: null });
  // Its turn comes in the last class of the one before.
  expect(await page("Ana", at(19, 19), 2)).toMatchObject({ coming: null, open: { plan: true }, work: { backlog: [{ number: 1 }, { number: 3, note: "Left from Sprint 1" }, { number: 4 }] } });
});

it("starts when the team says so, and not before its turn", async () => {
  const start = (who: string, sprint = 1, now = PLANNING) => startSprint(db, { actorId: ids[who]!, teamId, sprint, standIn: false }, now);
  expect(await start("Bo")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("TPM") });
  expect(await start("Out")).toMatchObject({ ok: false, status: 404 });
  expect(await start("Bo", 2)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("before it") });
  // Every role has to have someone.
  expect(await start("Ana")).toEqual({ ok: false, status: 409, message: "DevOps, Security, and Platform are empty, so the sprint can't start yet." });
  expect(await page("Ana")).toMatchObject({ needs: "DevOps, Security, and Platform are empty, so the sprint can't start yet.", late: false });
  await fill(1, ["Ana", "Ana", "Bo", "Bo"]);
  expect(await page("Ana")).toMatchObject({ stage: "plan", needs: null });
  expect(await Promise.all([start("Ana"), start("Ana", 1, at(9))])).toEqual([{ ok: true }, { ok: true }]);
  expect(await page("Bo")).toMatchObject({ stage: "progress", open: { plan: true } });
  // A role that gets empty doesn't stop it.
  await db.teamRole.deleteMany({ where: { teamId, sprint: 1 } });
  expect((await page("Bo"))!.stage).toBe("progress");
});

it("starts by itself at its first class when every role has someone, and waits for the last one otherwise", async () => {
  const stage = async (now: Date, sprint = 1) => (await page("Bo", now, sprint))!.stage;
  const pick = async (role: string, name: string | null, seen: string | null, now: Date) => pickRole(db, { actorId: ids.Ana!, teamId, sprint: 1, role, member: name && (await memberOf(name)), seen: seen && (await memberOf(seen)) }, now);
  await fill(1, ["Ana", "Ana", "Bo", "-"]);
  expect(await page("Bo", at(13))).toMatchObject({ stage: "plan", late: true, needs: "Platform is empty, so the sprint can't start yet." });
  // The last role starts it, also after its first class.
  expect(await pick("PLATFORM", "Bo", null, at(13))).toEqual({ ok: true });
  expect([await stage(at(13)), (await db.teamSprint.findFirstOrThrow({ where: { teamId } })).startedAt]).toEqual(["progress", at(13)]);
  await db.teamSprint.deleteMany({ where: { teamId } });
  // With every role filled before its first class nobody presses anything, and it stays on when someone gives a role back.
  expect([await stage(at(11)), await stage(at(12))]).toEqual(["plan", "progress"]);
  expect(await pick("PLATFORM", null, "Bo", at(14))).toEqual({ ok: true });
  expect([await stage(at(14)), (await db.teamSprint.findFirstOrThrow({ where: { teamId } })).startedAt]).toEqual(["progress", at(12)]);
  await db.teamSprint.deleteMany({ where: { teamId } });
  // Someone who left before the class has no role then. After it, that changes nothing.
  await fill(1, ["Ana", "Ana", "Bo", "Bo"]);
  await db.teamMember.updateMany({ where: { teamId, userId: ids.Bo! }, data: { leftAt: at(11) } });
  expect((await page("Ana", at(13)))!.stage).toBe("plan");
  await db.teamMember.updateMany({ where: { teamId, userId: ids.Bo! }, data: { leftAt: at(12, 21) } });
  expect((await page("Ana", at(13)))!.stage).toBe("progress");
  // It's the same for someone who was dropped, though they're still on the team's list.
  await db.teamMember.updateMany({ where: { teamId, userId: ids.Bo! }, data: { leftAt: null } });
  const drop = (droppedAt: Date | null) => db.cohortMembership.updateMany({ where: { userId: ids.Bo!, cohortId }, data: { droppedAt } });
  try {
    await drop(at(11));
    expect(await page("Ana", at(13))).toMatchObject({ stage: "plan", needs: expect.stringContaining("empty") });
    await drop(at(12, 21));
    expect((await page("Ana", at(13)))!.stage).toBe("progress");
  } finally {
    await drop(null);
  }
  await db.teamMember.updateMany({ where: { teamId, userId: ids.Bo! }, data: { leftAt: at(12, 21) } });
  // Nobody filled them at all: the team can still look back on the sprint.
  await db.teamRole.deleteMany({ where: { teamId } });
  expect([await page("Ana", at(19, 18)), await page("Ana", at(19, 19), 1)]).toMatchObject([{ stage: "plan" }, { stage: "progress", open: { retro: true } }]);
});

it("gives nobody the same role twice while someone on the team hasn't had it", async () => {
  await fill(1, ["Ana", "Ana", "Bo", "Bo"]);
  const [ana, bo] = [await memberOf("Ana"), await memberOf("Bo")];
  const pick = (role: string, member: string, sprint = 2) => pickRole(db, { actorId: ids.Bo!, teamId, sprint, role, member, seen: null }, at(20));
  expect(await pick("TPM", ana)).toEqual({ ok: false, status: 409, message: "Ana had TPM in Sprint 1. Someone who hasn't had it comes first." });
  expect([await pick("TPM", bo), await pick("DEVOPS", bo)]).toEqual([{ ok: true }, { ok: true }]);
  // Two people have four roles between them.
  expect(await pick("SECURITY", bo)).toMatchObject({ ok: false, message: "Bo has TPM and DevOps in this sprint. Nobody has more than 2." });
  expect([await pick("SECURITY", ana), await pick("PLATFORM", ana)]).toEqual([{ ok: true }, { ok: true }]);
  // Who filled in a role once the sprint was over did that for the record, so it isn't their turn.
  const late = { teamId, sprint: 1, role: "TPM" };
  await db.teamRole.deleteMany({ where: late });
  expect(await pickRole(db, { actorId: ids.Bo!, ...late, member: ana, seen: null }, at(20))).toEqual({ ok: true });
  expect(await pickRole(db, { actorId: ids.Bo!, teamId, sprint: 2, role: "TPM", member: null, seen: bo }, at(20))).toEqual({ ok: true });
  expect(await pick("TPM", ana)).toMatchObject({ ok: false, message: expect.stringContaining("has Security and Platform") });
  await db.teamRole.deleteMany({ where: { teamId, sprint: 2, role: "SECURITY" } });
  expect(await pick("TPM", ana)).toEqual({ ok: true });
  // Both had all four, so the third sprint is open to everyone.
  await Promise.all([fill(1, ["Ana", "Ana", "Bo", "Bo"]), fill(2, ["Bo", "Bo", "Ana", "Ana"])]);
  expect(await pick("TPM", ana, 3)).toEqual({ ok: true });
});

it("has a place to sit out for a fifth person, and moves someone who's picked for something else", async () => {
  await db.teamMember.createMany({ data: ["Out", "Cy", "Di"].map((name) => ({ teamId, userId: ids[name]!, joinedAt: at(1) })) });
  await fill(1, ["Ana", "Bo", "Cy", "Di"]);
  const now = at(20);
  const pick = async (role: string, name: string | null, { seen = null as string | null, gives = [] as string[] } = {}) => pickRole(db, { actorId: ids.Bo!, teamId, sprint: 2, role, member: name && (await memberOf(name)), seen, gives }, now);
  const has = async () => { const { roles, out } = (await page("Bo", now, 2))!; return [...roles, ...out].map(({ holder }) => holder?.name ?? null); };
  // Everyone else had a role in Sprint 1, so Out sat out.
  expect(await page("Bo", now, 2)).toMatchObject({ roles: [{ not: [{ name: "Ana", sprint: 1, over: true }] }, { not: [{ name: "Bo" }] }, { not: [{ name: "Cy" }] }, { not: [{ name: "Di" }] }], out: [{ id: "SITS_OUT", holder: null, byItself: false, not: [{ name: "Out", sprint: 1, over: true }] }] });
  expect(await pick("SITS_OUT", "Out")).toEqual({ ok: false, status: 409, message: "Out sat out in Sprint 1. Someone who hasn't comes first." });
  expect(await pick("SITS_OUT_2", "Ana")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("nobody sits out") });
  expect(await pick("SITS_OUT", "Ana")).toEqual({ ok: true });
  expect(await has()).toEqual([null, null, null, null, "Ana"]);
  // Whoever is picked for a role gives up what they had.
  expect(await pick("DEVOPS", "Ana", { gives: ["SITS_OUT"] })).toEqual({ ok: true });
  expect(await has()).toEqual([null, "Ana", null, null, null]);
  // And not when the page didn't say so, because a teammate just picked that.
  for (const gives of [[], ["SITS_OUT"]]) expect(await pick("SECURITY", "Ana", { gives })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("changed this meanwhile") });
  expect(await pick("SECURITY", "Ana", { gives: ["DEVOPS"] })).toEqual({ ok: true });
  expect(await has()).toEqual([null, null, "Ana", null, null]);
  const log = await db.auditLog.findMany({ where: { actorId: ids.Bo!, action: { startsWith: "team.role" }, metadata: { path: ["teamId"], equals: teamId } }, select: { action: true, targetId: true, metadata: true } });
  expect(log.map(({ action, targetId, metadata }) => `${action} ${(metadata as { role: string }).role} ${targetId === ids.Ana}`).sort()).toEqual(["team.role_cleared DEVOPS true", "team.role_cleared SITS_OUT true", "team.role_picked DEVOPS true", "team.role_picked SECURITY true", "team.role_picked SITS_OUT true"]);
  // Someone who sat out and left the team is still named there, and the team picks someone else.
  expect(await pick("SITS_OUT", "Cy")).toEqual({ ok: true });
  await db.teamMember.update({ where: { id: await memberOf("Cy") }, data: { leftAt: at(19) } });
  await db.teamMember.create({ data: { teamId, userId: ids.Staff!, joinedAt: at(1) } });
  expect(await page("Bo", now, 2)).toMatchObject({ out: [{ holder: { member: null, name: "Cy" } }] });
  expect(await pick("SITS_OUT", "Di")).toMatchObject({ ok: false, message: expect.stringContaining("changed this meanwhile") });
  expect(await pick("SITS_OUT", "Di", { seen: "left" })).toEqual({ ok: true });
  await db.teamMember.deleteMany({ where: { teamId, userId: ids.Staff! } });
  await db.teamMember.update({ where: { id: await memberOf("Cy") }, data: { leftAt: null } });
  // Once the team is smaller nobody sits out, and whoever was picked for that takes a role.
  await db.teamMember.update({ where: { id: await memberOf("Cy") }, data: { leftAt: at(19) } });
  expect(await page("Bo", now, 2)).toMatchObject({ out: [] });
  expect(await pick("TPM", "Di")).toEqual({ ok: true });
  expect(await db.teamRole.findMany({ where: { teamId, sprint: 2, userId: ids.Di! }, select: { role: true } })).toEqual([{ role: "TPM" }]);
  await db.teamMember.update({ where: { id: await memberOf("Cy") }, data: { leftAt: null } });
  // Once every role has someone, whoever is left sits out by itself, and the sprint can start.
  await fill(2, ["Out", "Cy", "Ana", "Bo"]);
  expect(await page("Bo", now, 2)).toMatchObject({ needs: null, out: [{ holder: { name: "Di" }, byItself: true }] });
  // Nobody else sees who could be picked.
  const read = await loadSprintToRead(db, PLACE, STAFF, teamId, { sprint: 2, week: null }, now);
  expect(read).toMatchObject({ out: [{ holder: { member: "on the team", name: "Di" }, not: [] }] });
});

it("keeps the roles of a finished sprint, and shows nobody else what they'd need to pick", async () => {
  const [ana, bo] = await Promise.all(["Ana", "Bo"].map(async (name) => (await db.teamMember.findFirstOrThrow({ where: { teamId, userId: ids[name]! } })).id));
  const pick = (role: string, now: Date) => pickRole(db, { actorId: ids.Bo!, teamId, sprint: 1, role, member: bo!, seen: null }, now);
  expect(await pick("DEVOPS", at(19, 19))).toEqual({ ok: true });
  await close("Ana", { now: at(19, 19) });
  expect(await pick("SECURITY", at(19, 19))).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("finished") });
  const read = JSON.stringify(await loadSprintToRead(db, PLACE, STAFF, teamId, { sprint: 1, week: null }, at(20)));
  for (const id of [ana!, bo!]) expect(read).not.toContain(id);
  // The staff's notes about a team aren't for someone who's on it, also when they look after its track.
  const notesFor = async (id: string) => (await loadSprintToRead(db, PLACE, { ...STAFF, id }, teamId, { sprint: 1, week: null }, at(20)))!.notesHere;
  expect([await notesFor("staff"), await notesFor(ids.Bo!)]).toEqual([true, false]);
});

it("opens the sprint of a week, with the notes of that week", async () => {
  expect(await loadOwnSprints(db, ids.Ana!, { sprint: null, week: 3 }, at(26))).toMatchObject([{ sprint: 1, standup: { week: 3 }, notes: [{ week: 4 }, { week: 3 }, { week: 2 }] }]);
  // A class before the first sprint is on its page, and one that's still ahead has no boxes.
  expect(await loadOwnSprints(db, ids.Ana!, { sprint: null, week: 2 }, PLANNING)).toMatchObject([{ sprint: 1, standup: { week: 2 } }]);
  expect(await loadOwnSprints(db, ids.Ana!, { sprint: null, week: 6 }, PLANNING)).toMatchObject([{ sprint: 2, standup: null, notes: [] }]);
});

it("says in the Backlog when someone who isn't on the team opened an issue", async () => {
  await withRepo();
  const { accountId } = await db.account.findFirstOrThrow({ where: { userId: ids.Bo!, providerId: "github" } });
  const wrote = (number: number, authorId: string | null, more = {}) => ({ repoId: REPO, pull: false, changedAt: at(1), number, title: `Issue ${number}`, labels: ["type: bug"], assigneeIds: [], authorId, ...more });
  await db.gitHubIssue.createMany({ data: [wrote(11, "a-stranger"), wrote(12, accountId), wrote(13, null), wrote(14, "a-stranger", { milestone: 2 })] });
  const notes = async () => Object.fromEntries((await page("Ana"))!.work!.backlog.filter(({ number }) => number > 10).map(({ number, note }) => [number, note]));
  expect(await notes()).toEqual({ 11: "From outside your team", 12: null, 13: null, 14: "Left from Week 2" });
  // Someone on the team put its label on, so it's theirs.
  await db.team.updateMany({ where: { id: teamId }, data: { repoLabels: ["module: map"] } });
  await db.gitHubIssue.updateMany({ where: { repoId: REPO, number: 11 }, data: { labels: ["module: map"] } });
  expect(await notes()).toEqual({ 11: null });
});

it("shows what GitHub says, and keeps only counts and numbers when it's closed", async () => {
  await withRepo();
  const before = (await page("Ana"))!.work!;
  expect(featuresOf(before)).toMatchObject([{ number: 2, week: 3, done: true, nobody: false }, { number: 3, week: 4, done: false, nobody: true }]);
  expect([before.also, before.backlog.map(({ number, note }) => [number, note])]).toEqual([[], [[1, "Left from Week 2"], [4, null]]]);
  expect(JSON.stringify(before)).not.toContain("assignee");
  expect((await page("Ana", LAST_CLASS))!.before).toEqual(["1 issue isn't done. It goes back to the Backlog, and nothing changes on GitHub.", "The retro is empty, and you can't write it once the sprint is finished.", ...[3, 4].map((week) => `Someone has no standup note for Week ${week}, and nobody can write one once the sprint is finished.`), "Nobody is TPM of Sprint 2 yet.", "Sprint 2 has no goal yet."]);
  expect(await close("Bo")).toMatchObject({ ok: false, status: 409 });
  expect(await close("Ana")).toEqual({ ok: true });
  // What's done later doesn't change it.
  await db.gitHubIssue.updateMany({ where: { repoId: REPO }, data: { closedAt: at(20), labels: ["type: feature", "size: large"] } });
  expect(await page("Bo", at(22), 1)).toMatchObject({ closed: { by: "Ana", features: { all: 2, done: 1, left: [3] } }, open: { plan: false, retro: false } });
  // Not even a size that someone gives it later.
  expect(featuresOf((await page("Bo", at(22), 1))!.work!).map(({ size }) => size)).toEqual([null, null]);
  expect(JSON.stringify(await db.teamSprint.findMany({ where: { teamId } }))).not.toContain("Feature");
});

it("says who opened a pull request for nothing in the sprint, when that's someone on the team", async () => {
  await withRepo();
  const { accountId } = await db.account.findFirstOrThrow({ where: { userId: ids.Bo!, providerId: "github" } });
  const pull = (number: number, authorId: string | null, closing: number[] = []) => ({ repoId: REPO, pull: true, changedAt: at(1), number, title: `Pull ${number}`, labels: [], assigneeIds: [], authorId, closing });
  // One for a feature of the sprint, one for a feature that isn't in it, and one by someone outside the team.
  await db.gitHubIssue.createMany({ data: [pull(10, accountId, [3]), pull(11, accountId, [4]), pull(12, "someone-else"), pull(13, null)] });
  const bo = await memberOf("Bo");
  expect((await page("Ana"))!.work!.also).toMatchObject([{ number: 11, by: { member: bo, name: "Bo" }, for: "other" }, { number: 12, by: null, for: null }, { number: 13, by: null, for: null }]);
  // The staff read the name, and nothing they could pick with.
  const read = await loadSprintToRead(db, PLACE, STAFF, teamId, { sprint: 1, week: null }, PLANNING);
  expect(read!.work!.also[0]).toMatchObject({ by: { member: null, name: "Bo" } });
  expect(JSON.stringify(read)).not.toContain(accountId);
});

it("keeps the size of a bug too once it's finished", async () => {
  await withRepo();
  await db.gitHubIssue.create({ data: { repoId: REPO, pull: false, changedAt: at(1), number: 5, title: "Bug 5", labels: ["type: bug", "size: small"], milestone: 3, assigneeIds: [] } });
  expect(await close("Ana")).toEqual({ ok: true });
  await db.gitHubIssue.update({ where: { repoId_number: { repoId: REPO, number: 5 } }, data: { labels: ["type: bug", "size: large"] } });
  expect(allOf((await page("Ana", at(22), 1))!.work!).find(({ number }) => number === 5)).toMatchObject({ kind: "bug", size: "small" });
  expect([kindOf(["type: bug"]), kindOf(["type: bug", "type: feature"])]).toEqual(["bug", null]);
});

it("finishes only with the retro that they looked at", async () => {
  const finish = (wentWell: string) => closeSprint(db, { actorId: ids.Ana!, teamId, sprint: 1, standIn: false, retro: { wentWell, change: "", tryNext: wentWell } }, LAST_CLASS);
  await save("Bo", "retro", "Pairing", { standIn: true, now: LAST_CLASS });
  expect(await finish("")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("changed the retro") });
  expect(await finish("Pairing")).toEqual({ ok: true });
});

it("knows which sprint is planned when a class is missing", async () => {
  const plans = async (now: Date) => (await sprintsNow(db, { semesterId: SEMESTER, track: "WEB_DEV", sectionId }, now)).filter((one) => one.plans).map(({ sprint }) => sprint);
  const four = await db.classSession.findFirstOrThrow({ where: { sectionId, week: 4 } });
  await db.classSession.delete({ where: { id: four.id } });
  try {
    // Sprint 1 has no last class, so the one after it ends it, and Sprint 2 opens there.
    expect([await plans(PLANNING), await plans(at(20)), await plans(at(26, 18)), await plans(at(26, 19)), await plans(at(26))]).toEqual([[1], [1], [1], [1, 2], [2]]);
    // The team looks back on it and finishes it there too.
    await withRepo();
    expect(await page("Ana", at(20))).toMatchObject({ sprint: 1, ends: at(26), open: { plan: true, retro: false } });
    expect(await close("Ana", { now: at(20) })).toMatchObject({ ok: false, status: 409 });
    expect(await save("Ana", "retro", "Pairing", { now: at(26, 19) })).toEqual({ ok: true });
    expect(await page("Ana", at(26))).toMatchObject({ sprint: 1, open: { retro: true } });
    expect(await close("Ana", { now: at(26) })).toEqual({ ok: true });
    // What it left goes back to the Backlog, also from the week without a class.
    expect((await page("Bo", at(26)))!).toMatchObject({ sprint: 2, work: { backlog: expect.arrayContaining([expect.objectContaining({ number: 3, note: "Left from Sprint 1" })]) } });
  } finally {
    await db.classSession.create({ data: four });
  }
});

it("ends the last sprint with the last class it has", async () => {
  const last = [10, 11].map((week) => ({ sectionId, week, startsAt: at(5 + (week - 2) * 7) }));
  await db.classSession.createMany({ data: last });
  try {
    const [start, end] = last.map(({ startsAt }) => startsAt);
    const sprints = async (now: Date) => (await sprintsNow(db, { semesterId: SEMESTER, track: "WEB_DEV", sectionId }, now)).at(-1);
    // Its last week is Week 12.
    expect(await sprints(start!)).toMatchObject({ weeks: [11, 12], is: "now", lastClass: end });
    expect(await sprints(end!)).toMatchObject({ is: "over", plans: false });
  } finally {
    await db.classSession.deleteMany({ where: { sectionId, week: { in: [10, 11] } } });
  }
});

it("stops changes once it's closed, and only the staff of the track open it again", async () => {
  await save("Ana", "retro", "Pairing", { now: LAST_CLASS });
  expect((await Promise.all([close("Ana"), close("Ana")])).filter(({ ok }) => ok)).toHaveLength(1);
  const seen = LAST_CLASS.toISOString();
  expect(await save("Ana", "retro", "Changed", { seen, now: at(20) })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("finished") });
  for (const who of [OTHER_STAFF, { ...STAFF, roles: ["FELLOW" as const], staffRoles: [] }]) expect(await reopenSprint(db, { actorId: ids.Staff!, who, teamId, sprint: 1 })).toMatchObject({ ok: false, status: 403 });
  expect(await loadSprintToRead(db, PLACE, STAFF, teamId, { sprint: 1, week: null }, at(20))).toMatchObject({ reopens: true, retro: { text: { wentWell: "Pairing" } }, closed: { features: null } });
  expect(await reopenSprint(db, { actorId: ids.Staff!, who: STAFF, teamId, sprint: 1 })).toEqual({ ok: true });
  expect(await reopenSprint(db, { actorId: ids.Staff!, who: STAFF, teamId, sprint: 1 })).toMatchObject({ ok: false, status: 409 });
  expect(await save("Ana", "retro", "Changed", { seen, now: at(20) })).toEqual({ ok: true });
  const log = await db.auditLog.findMany({ where: { targetId: teamId, action: { startsWith: "team.sprint" } }, orderBy: { createdAt: "asc" } });
  expect(log.map(({ action, actorId }) => [action, actorId])).toEqual([["team.sprint_closed", ids.Ana], ["team.sprint_reopened", ids.Staff]]);
  expect(JSON.stringify(log)).not.toContain("Pairing");
});

it("locks the standup notes of a closed sprint, and only those", async () => {
  const members = await db.teamMember.findMany({ where: { teamId }, select: { id: true, userId: true } });
  const note = (by: string, about: string, did: string, { week = 4, seen = null as string | null, now = LAST_CLASS, standIn = false } = {}) => saveStandup(db, { actorId: ids[by]!, teamId, week, member: members.find(({ userId }) => userId === ids[about])!.id, ...NO_STANDUP, did, seen, standIn }, now);
  const standup = async (week: number, now = at(26)) => (await loadTeamStandups(db, ids.Bo!, week, now))[0]!;
  for (const about of ["Ana", "Bo"]) expect(await note("Ana", about, "Search")).toEqual({ ok: true });
  expect((await page("Ana", LAST_CLASS))!.before.filter((one) => one.includes("standup"))).toEqual([expect.stringContaining("Week 3")]);
  expect((await standup(4)).locked).toBe(false);
  // Someone's own page has a link to each week they can still write about.
  const canWrite = async () => (await loadStandups(db, ids.Bo!, [SEMESTER], undefined, at(26))).flatMap(({ notes }) => notes.filter((one) => one.open).map(({ week }) => week));
  expect(await canWrite()).toEqual(expect.arrayContaining([3, 4, 5]));
  await close("Ana");
  expect(await canWrite()).toContain(5);
  for (const week of [3, 4]) expect(await canWrite()).not.toContain(week);
  expect((await standup(4)).locked).toBe(true);
  // The class before Sprint 1 is on its page, so it's locked with it.
  expect((await standup(2)).locked).toBe(true);
  expect(await canWrite()).not.toContain(2);
  const [seen, late] = [LAST_CLASS.toISOString(), at(26)];
  const refused = { ok: false, status: 409, message: "This sprint is finished and locked. CTP staff can open it again." };
  // The TPM, someone standing in and a fellow's own version. Taking one away and filling in an earlier week are changes too.
  for (const change of [note("Ana", "Bo", "Changed", { seen, now: late }), note("Bo", "Ana", "Changed", { seen, now: late, standIn: true }), note("Bo", "Bo", "Mine", { now: late }), note("Ana", "Bo", "", { seen, now: late }), note("Ana", "Bo", "Late", { week: 3, now: late }), note("Ana", "Bo", "Late", { week: 2, now: late })]) expect(await change).toEqual(refused);
  expect((await standup(4)).people.map(({ name, note: saved, own }) => [name, saved?.did, own?.did])).toEqual([["Ana", undefined, "Search"], ["Bo", "Search", undefined]]);
  // The page of the finished sprint still has them, so what someone typed can stay in its boxes.
  expect(await loadOwnSprints(db, ids.Bo!, { sprint: 1, week: null }, late)).toMatchObject([{ stage: "finished", standup: { week: 4, locked: true } }]);
  // The next sprint goes on.
  expect((await standup(5)).locked).toBe(false);
  expect(await note("Bo", "Bo", "The map", { week: 5, now: late })).toEqual({ ok: true });
  await reopenSprint(db, { actorId: ids.Staff!, who: STAFF, teamId, sprint: 1 });
  expect(await note("Bo", "Bo", "Mine", { now: late })).toEqual({ ok: true });
});

it("isn't for anyone who isn't on the team, or who left", async () => {
  expect(await page("Out")).toBeUndefined();
  expect(await save("Out", "plan", "Hi", { standIn: true })).toMatchObject({ ok: false, status: 404 });
  expect(await close("Out", { standIn: true })).toMatchObject({ ok: false, status: 404 });
  expect(await loadSprintToRead(db, [], STAFF, teamId, { sprint: 1, week: null }, PLANNING)).toBeNull();
  expect(await loadSprintToRead(db, [{ semesterId: SEMESTER, track: "DATA_SCIENCE" }], STAFF, teamId, { sprint: 1, week: null }, PLANNING)).toBeNull();
  // Without its TPM, the others go on.
  await db.teamMember.updateMany({ where: { teamId, userId: ids.Ana! }, data: { leftAt: at(8) } });
  expect(await save("Ana", "plan", "Gone")).toMatchObject({ ok: false, status: 404 });
  expect((await page("Bo"))!.tpm).toBeNull();
  expect(await save("Bo", "plan", "Search")).toEqual({ ok: true });
});

it("isn't there for a team without a project", async () => {
  await db.team.update({ where: { id: teamId }, data: { noProject: true, project: "", projectUrl: null, repoUrl: null } });
  expect(await page("Ana")).toBeUndefined();
  expect(await loadSprintToRead(db, PLACE, STAFF, teamId, { sprint: 1, week: null }, PLANNING)).toBeNull();
  expect(await closeSprint(db, { actorId: ids.Ana!, teamId, sprint: 1, standIn: false }, at(20))).toMatchObject({ ok: false, status: 404 });
});

/** Starts a save that has to wait for a change, and gives what the save says once that change is in. */
async function savingDuring(change: (tx: Tx) => Promise<unknown>) {
  const { saving } = await db.$transaction(async (tx) => {
    await change(tx);
    const saving = save("Ana", "plan", "Too late");
    await new Promise((done) => setTimeout(done, 500));
    return { saving };
  });
  return saving;
}

it("keeps nothing that waited while the project was taken off, or while the account was closed", async () => {
  expect(await savingDuring((tx) => tx.team.update({ where: { id: teamId }, data: { noProject: true, project: "", projectUrl: null, repoUrl: null } }))).toMatchObject({ ok: false, status: 404 });
  await db.team.update({ where: { id: teamId }, data: { noProject: false } });
  try {
    expect(await savingDuring((tx) => tx.user.update({ where: { id: ids.Ana! }, data: { status: "CLOSED" } }))).toMatchObject({ ok: false, status: 404 });
  } finally {
    await db.user.update({ where: { id: ids.Ana! }, data: { status: "ACTIVE" } });
  }
  expect(await db.teamSprint.count({ where: { teamId } })).toBe(0);
});

it("changes nothing about roles, badges or levels", async () => {
  const count = () => Promise.all([db.teamBadge.count({ where: { teamId } }), db.teamRole.findMany({ where: { teamId } }), db.badge.findMany({ where: { userId: { in: Object.values(ids) } } })]);
  const [before, roles] = [await count(), await loadTeamRoles(db, ids.Ana!, at(22))];
  await close("Ana");
  expect(await count()).toEqual(before);
  expect(await loadTeamRoles(db, ids.Ana!, at(22))).toEqual(roles);
  expect(JSON.stringify(roles)).not.toContain("lastClass");
});

it("keeps the team's North Star, from anyone on it, and never over a newer one", async () => {
  const star = (who: string, text: string, seen: string | null, now = PLANNING) => saveNorthStar(db, { actorId: ids[who]!, teamId, text, seen }, now);
  expect((await page("Bo"))!.northStar).toEqual({ text: "", at: null });
  // Bo isn't the TPM.
  expect(await star("Bo", "Nobody studies on the stairs.", null)).toEqual({ ok: true });
  expect(await star("Ana", "Mine", null, at(9))).toMatchObject({ ok: false, status: 409 });
  expect(await star("Ana", "Everyone has a desk.", PLANNING.toISOString(), at(9))).toEqual({ ok: true });
  expect((await page("Bo"))!.northStar).toEqual({ text: "Everyone has a desk.", at: at(9).toISOString() });
  expect((await loadSprintToRead(db, PLACE, STAFF, teamId, { sprint: 1, week: null }, PLANNING))!.northStar.text).toBe("Everyone has a desk.");
  expect(await star("Out", "Hi", at(9).toISOString())).toMatchObject({ ok: false, status: 404 });
});

it("finishes one sprint and starts the next in the same class", async () => {
  await Promise.all([fill(1, ["Ana", "Ana", "Bo", "Bo"]), fill(2, ["Bo", "Bo", "Ana", "Ana"])]);
  expect(await save("Ana", "retro", "Pairing", { now: LAST_CLASS })).toEqual({ ok: true });
  expect(await page("Ana", LAST_CLASS)).toMatchObject({ sprint: 1, sprints: [1, 2] });
  expect(await close("Ana")).toEqual({ ok: true });
  // The page goes on with the next one, with what they wanted to try.
  expect(await page("Bo", LAST_CLASS)).toMatchObject({ sprint: 2, stage: "plan", coming: null, canStart: true, needs: null, tryNow: "Pairing", open: { plan: true, retro: false } });
  expect(await save("Bo", "plan", "Photos", { sprint: 2, now: LAST_CLASS })).toEqual({ ok: true });
  expect(await startSprint(db, { actorId: ids.Bo!, teamId, sprint: 2, standIn: false }, LAST_CLASS)).toEqual({ ok: true });
  expect(await page("Bo", LAST_CLASS)).toMatchObject({ sprint: 2, stage: "progress", plan: { text: { goal: "Photos" } } });
});

it("has the whole sprint for a team with a partner, and nothing from GitHub, also when something was left", async () => {
  await withRepo();
  expect((await page("Ana"))!.work).not.toBeNull();
  const { id: partner } = await db.user.create({ data: { name: "Tomas", email: `tomas-${randomUUID()}@ctp-test.example`, emailVerified: true, role: "EPL_PARTNER", partnerCohorts: { create: { cohortId } } } });
  try {
    await db.teamPartner.create({ data: { teamId, userId: partner, cohortId } });
    await fill(1, ["Ana", "Ana", "Bo", "Bo"]);
    expect(await save("Ana", "plan", "Search works")).toEqual({ ok: true });
    expect(await startSprint(db, { actorId: ids.Ana!, teamId, sprint: 1, standIn: false }, PLANNING)).toEqual({ ok: true });
    expect(await page("Ana", at(13))).toMatchObject({ partner: true, stage: "progress", plan: { text: { goal: "Search works" } }, tpm: { name: "Ana" }, work: null, nudge: null, ask: null, waits: { clashes: [], waits: [] }, standup: { week: 3 } });
    expect(await save("Ana", "retro", "Pairing", { now: LAST_CLASS })).toEqual({ ok: true });
    expect((await page("Ana", LAST_CLASS))!.before.join(" ")).not.toMatch(/GitHub|Backlog/);
    expect(await close("Ana")).toEqual({ ok: true });
    expect(await page("Ana", at(22), 1)).toMatchObject({ stage: "finished", retro: { text: { wentWell: "Pairing" } }, closed: { features: null } });
  } finally {
    await db.user.delete({ where: { id: partner } });
  }
});

it("has nothing from GitHub when another team with the same repo has a partner", async () => {
  await withRepo();
  const { id: partner } = await db.user.create({ data: { name: "Tomas", email: `tomas-${randomUUID()}@ctp-test.example`, emailVerified: true, role: "EPL_PARTNER", partnerCohorts: { create: { cohortId } } } });
  try {
    const { id: other } = await db.team.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "Larks", sectionId, repoUrl: `https://github.com/${REPO}/map` } });
    await db.teamPartner.create({ data: { teamId: other, userId: partner, cohortId } });
    expect((await page("Ana"))!.work).toBeNull();
  } finally {
    await db.user.delete({ where: { id: partner } });
  }
});

it("has nothing for a team that plans somewhere else, and keeps what it wrote", async () => {
  expect(await save("Ana", "plan", "Search works")).toEqual({ ok: true });
  await db.team.update({ where: { id: teamId }, data: { plansHere: false } });
  expect(await page("Ana")).toBeUndefined();
  expect(await loadSprintToRead(db, PLACE, STAFF, teamId, { sprint: 1, week: null }, PLANNING)).toBeNull();
  expect(await loadTeamStandups(db, ids.Ana!, 4, LAST_CLASS)).toEqual([]);
  expect(await loadTeamRoles(db, ids.Ana!, PLANNING)).toEqual([]);
  const refused = { ok: false, status: 404 };
  expect(await save("Ana", "plan", "More", { seen: PLANNING.toISOString() })).toMatchObject(refused);
  expect(await startSprint(db, { actorId: ids.Ana!, teamId, sprint: 1, standIn: false }, PLANNING)).toMatchObject(refused);
  expect(await close("Ana")).toMatchObject(refused);
  expect(await reopenSprint(db, { actorId: ids.Staff!, who: STAFF, teamId, sprint: 1 })).toMatchObject(refused);
  expect(await saveNorthStar(db, { actorId: ids.Ana!, teamId, text: "Hi", seen: null }, PLANNING)).toMatchObject(refused);
  expect(await pickRole(db, { actorId: ids.Ana!, teamId, sprint: 1, role: "DEVOPS", member: null, seen: null }, PLANNING)).toMatchObject({ ok: false });
  await db.team.update({ where: { id: teamId }, data: { plansHere: true } });
  expect((await page("Ana"))!.plan).toMatchObject({ text: { goal: "Search works" } });
});

/** Cy's team looks at Ana and Bo's. */
const cats = async () => (await db.team.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "Cats", sectionId, members: { create: { userId: ids.Cy! } } } })).id;
const look = (id: string | null, { whole = [] as typeof PLACE, places = PLACE, now = PLANNING, sprint = null as number | null } = {}) => loadAnySprint(db, { places, whole }, { id: ids.Cy!, roles: ["FELLOW"], staffRoles: [], extraPermissions: [] }, id, { sprint, week: null }, now);

it("shows another team the goal, the roles and the issues of a sprint, and nothing else", async () => {
  const own = await cats();
  await withRepo();
  const { accountId } = await db.account.findFirstOrThrow({ where: { userId: ids.Ana!, providerId: "github" }, select: { accountId: true } });
  await db.gitHubIssue.updateMany({ where: { repoId: REPO, number: 2 }, data: { assigneeIds: [accountId] } });
  await db.gitHubRepo.update({ where: { id: REPO }, data: { private: false } });
  await fill(1, ["Ana", "Bo", "-", "-"]);
  await saveSprintText(db, { actorId: ids.Ana!, teamId, sprint: 1, seen: null, standIn: false, part: "plan", text: { goal: "Search works", away: "Bo on Friday", waitsOn: "A key from staff" } }, PLANNING);
  await saveNorthStar(db, { actorId: ids.Ana!, teamId, text: "Everyone has a desk.", seen: null }, PLANNING);
  const { teams, open } = await look(teamId);
  // Their own team is first.
  expect(teams).toEqual([{ id: own, name: "Cats", yours: true }, { id: teamId, name: "Owls", yours: false }]);
  expect(open).toEqual({
    board: {
      id: teamId, name: "Owls", project: expect.any(String), cohort: expect.any(String), sprints: [1], sprint: 1, opens: { now: 1, plan: 1 }, weeks: [3, 4], stage: "plan", coming: false, goal: "Search works", isPrivate: false,
      roles: [["TPM", "Ana"], ["DEVOPS", "Bo"], ["SECURITY", null], ["PLATFORM", null]].map(([id, holder]) => ({ id, name: expect.any(String), holder })),
      issues: [
        { number: 3, title: "Feature 3", url: `https://github.com/${REPO}/map/issues/3`, kind: null, week: 4, due: at(19), done: false, who: [] },
        { number: 2, title: "Feature 2", url: `https://github.com/${REPO}/map/issues/2`, kind: null, week: 3, due: at(12), done: true, who: ["Ana"] },
      ],
    },
  });
  // Without a team in the address, or with one that isn't there, it's their own.
  for (const id of [null, "nobody's"]) expect((await look(id)).open).toMatchObject({ board: { name: "Cats" } });
  expect([(await look(null)).missing, (await look("nobody's")).missing, (await look(teamId)).missing]).toEqual([undefined, true, undefined]);
  // One that nobody plans yet says nothing about what someone wrote or picked for it.
  await fill(3, ["Bo", "-", "-", "-"]);
  expect((await look(teamId, { sprint: 3 })).open).toMatchObject({ board: { sprint: 3, coming: true, goal: "", roles: [], issues: [] } });
  // Someone who left isn't named.
  await db.teamMember.updateMany({ where: { teamId, userId: ids.Ana! }, data: { leftAt: PLANNING } });
  expect(JSON.stringify((await look(teamId)).open)).not.toContain("Ana");
});

it("keeps the issues of a private repo with their team", async () => {
  await cats();
  await withRepo();
  // Also while GitHub hasn't said which it is.
  for (const isPrivate of [true, null]) {
    await db.gitHubRepo.update({ where: { id: REPO }, data: { private: isPrivate } });
    expect((await look(teamId)).open).toMatchObject({ board: { issues: null, isPrivate: true } });
  }
});

it("has everything for whoever may read the plan there, and nothing to press", async () => {
  await save("Ana", "plan", "Search works");
  const { open } = await look(teamId, { whole: PLACE });
  expect(open).toMatchObject({ whole: { plan: { text: { goal: "Search works" } }, reopens: false }, issues: null });
  // The plan only counts the issues, so they come with it until the sprint starts. A private repo's too, because they read those anyway.
  await withRepo();
  expect((await look(teamId, { whole: PLACE })).open).toMatchObject({ whole: { stage: "plan" }, issues: [{ number: 3, done: false }, { number: 2, done: true }] });
  expect(await look(teamId, { places: [] })).toEqual({ teams: [], open: null });
});

it("leaves out a team with an EPL partner for other teams, and one that plans somewhere else for everyone", async () => {
  const own = await cats();
  const partner = { userId: ids.Di!, cohortId };
  await db.partnerCohort.create({ data: partner });
  await db.teamPartner.create({ data: { ...partner, teamId } });
  // The same as for a team that isn't there.
  expect(await look(teamId)).toEqual(await look("nobody's"));
  expect(await look(teamId)).toMatchObject({ teams: [{ id: own }], missing: true, open: { board: { id: own } } });
  expect(await look(teamId, { whole: PLACE })).toMatchObject({ teams: [{ id: own }, { id: teamId }], open: { whole: { id: teamId } } });
  await db.partnerCohort.delete({ where: { userId_cohortId: partner } });
  await db.team.update({ where: { id: teamId }, data: { plansHere: false } });
  expect((await look(teamId, { whole: PLACE })).teams).toEqual([{ id: own, name: "Cats", yours: true }]);
});

it("is for whoever is on a team there now, and for its TAs and instructors", async () => {
  await cats();
  const as = (who: string, role?: "FELLOW" | "TA" | "INSTRUCTOR", { track = "WEB_DEV" as "WEB_DEV" | "DATA_SCIENCE", semesterId = SEMESTER } = {}): HomeworkViewer => ({ userId: ids[who]!, places: role ? [{ role, sectionId, sectionName: "Friday", sectionSlug: "friday", cohortId, semesterId, track }] : [] });
  const where = (viewer: HomeworkViewer) => sprintPlaces(db, viewer, PLANNING);
  expect(await where(as("Cy"))).toEqual(PLACE);
  for (const role of ["TA", "INSTRUCTOR"] as const) expect(await where(as("Staff", role))).toEqual(PLACE);
  // A fellow without a team, and a TA and an instructor of another track, or whose semester is over.
  for (const nobody of [as("Out", "FELLOW"), as("Staff"), ...(["TA", "INSTRUCTOR"] as const).flatMap((role) => [as("Staff", role, { track: "DATA_SCIENCE" }), as("Staff", role, { semesterId: `${COHORT}:fall` })])]) expect(await where(nobody)).toEqual([]);
  await db.cohortMembership.updateMany({ where: { userId: ids.Cy!, cohortId }, data: { droppedAt: PLANNING } });
  expect(await where(as("Cy", "FELLOW"))).toEqual([]);
  await db.cohortMembership.updateMany({ where: { userId: ids.Cy!, cohortId }, data: { droppedAt: null } });
});
