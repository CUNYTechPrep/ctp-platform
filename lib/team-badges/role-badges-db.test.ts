// Role badges against the local Postgres (DATABASE_URL): who met what a role asks for by GitHub's events, who decides, and who may look.

import "dotenv/config";
import { randomInt, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";

import type { Manager } from "../admin/managers";
import { changeBadge, listBadgeHolders } from "../badges/service";
import { createNodeClient } from "../db-node";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import { readEvent } from "../github/events";
import { keepEvent } from "../github/store";
import type { HomeworkViewer } from "../homework/access";
import { loadRolePage, loadRoleResults, sprintDates, toDecide } from "./role-badges";
import { roleOutcome, roleProgress } from "./role-checks";
import { decideRoleBadge } from "./role-decision";
import { pickRole } from "./roles";
import { TEAM_BADGES } from "./sets";
import { loadTeamWork, workPlaces } from "./work";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `role-badges-${RUN}`;
const NAME = `owls-${RUN}/map`;
const APP = randomInt(1e9, 2e9);
const REPO = { id: randomInt(1e9, 2e9), full_name: NAME, default_branch: "main" };
const SEMESTER = `${COHORT}:spring`;
const PEOPLE = { Ana: randomInt(1e9, 2e9), Bo: randomInt(1e9, 2e9) };
const ids: Record<string, string> = {};
let [cohortId, sectionId, teamId] = ["", "", ""];
/** Sprint 1 is Weeks 3 and 4, with classes on March 5 and 12. */
const at = (day: number, hour = 20) => new Date(Date.UTC(2094, 2, day, hour));
const OVER = at(13);

let run = 0;
async function send(name: string, payload: object) {
  const event = readEvent(name, { installation: { id: APP }, repository: REPO, ...payload }, null);
  if (event === "unreadable") throw new Error(`${name} is unreadable`);
  if (event) await keepEvent(db, event);
}
const built = (day: number, conclusion: string, more: object = {}, action = "completed") =>
  send("workflow_run", { action, workflow_run: { id: ++run, workflow_id: 7, run_attempt: 1, name: "CodeQL", path: ".github/workflows/codeql.yml", event: "push", head_branch: "main", head_sha: `sha-${run}`, conclusion, updated_at: at(day, 15).toISOString(), ...more } });
const alert = (name: "code_scanning_alert" | "dependabot_alert", action: string, number: number, times: { fixed?: number; changed: number }, more: object = {}) =>
  send(name, { action, ...more, alert: { number, state: "open", created_at: at(2).toISOString(), updated_at: at(times.changed).toISOString(), fixed_at: times.fixed ? at(times.fixed).toISOString() : null, dismissed_at: null } });
const page = (who: string, role: "TPM" | "DEVOPS" | "SECURITY" | "PLATFORM", now = OVER) => loadRolePage(db, ids[who]!, role, now);
const results = (who: string, now = OVER) => loadRoleResults(db, { userId: ids[who]!, teamId }, now);
const met = async (who: string, role: "DEVOPS" | "SECURITY" | "PLATFORM") => (await results(who)).some((one) => one.role === role && one.is === "met");
const web: Manager = { roles: ["STAFF"], staffRoles: ["WEB_DEV"], extraPermissions: [], teaches: [] };
const decide = (who: string, more: object = {}, manager = web, now = OVER) => decideRoleBadge(db, { actorId: ids.Staff!, manager, userId: ids[who]!, teamId, sprint: 1, role: "DEVOPS", give: true, note: undefined, ...more }, now);

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } })).id;
  for (const [name, accountId] of Object.entries(PEOPLE)) {
    ids[name] = (await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, role: "FELLOW", accounts: { create: { providerId: "github", accountId: String(accountId) } } } })).id;
    await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
  }
  ids.Staff = (await db.user.create({ data: { name: "Staff", email: `staff-${RUN}@ctp-test.example`, emailVerified: true, role: "STAFF" } })).id;
  const classes = [[2, new Date("2094-02-26T20:00:00Z")], [3, at(5)], [4, at(12)], [5, at(19)]].map(([week, startsAt]) => ({ week: week as number, startsAt: startsAt as Date }));
  sectionId = (await db.section.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: classes } } })).id;
});
beforeEach(async () => {
  teamId = (await db.team.create({ data: { cohortId, semesterId: SEMESTER, track: "WEB_DEV", name: "Owls", sectionId, repoUrl: `https://github.com/${NAME}`, members: { create: [ids.Ana!, ids.Bo!].map((userId) => ({ userId, joinedAt: at(1) })) } } })).id;
  await db.teamRole.createMany({ data: ["DEVOPS", "SECURITY", "PLATFORM"].map((role) => ({ teamId, sprint: 1, role, userId: ids.Ana! })) });
});
afterEach(async () => {
  await db.team.deleteMany({ where: { cohortId } });
  await db.gitHubRepo.deleteMany({ where: { installationId: String(APP) } });
  await db.badge.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  await db.auditLog.deleteMany({ where: { targetId: { in: Object.values(ids) } } });
});
afterAll(async () => {
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

it("counts who met it, and gives nobody a badge", async () => {
  await built(1, "success");
  await built(10, "success");
  // Nothing before the sprint is over.
  expect(await results("Ana", at(11))).toEqual([]);
  expect(await met("Bo", "DEVOPS")).toBe(false);
  expect((await results("Ana")).find(({ role }) => role === "DEVOPS")).toMatchObject({ team: "Owls", sprint: 1, is: "met", given: false, declined: false, has: false });
  // Sprint 2 is on now, and somebody else can have the role in it.
  expect(await page("Ana", "DEVOPS")).toMatchObject({ has: false, teams: [{ sprint: { sprint: 2 }, yours: false, progress: null, before: [{ sprint: 1, is: "met", given: false }] }] });
  expect(await db.badge.count({ where: { userId: ids.Ana! } })).toBe(0);
  // A team that plans somewhere else has no roles to look at.
  await db.team.updateMany({ where: { cohortId }, data: { plansHere: false } });
  expect(await results("Ana")).toEqual([]);
  expect(await met("Ana", "DEVOPS")).toBe(false);
  expect((await page("Ana", "DEVOPS")).teams).toEqual([]);
  await db.team.updateMany({ where: { cohortId }, data: { plansHere: true } });
});

it("gives it once, with who decided", async () => {
  await built(1, "success");
  expect(await decide("Ana")).toEqual({ ok: true });
  expect((await results("Ana")).find(({ role }) => role === "DEVOPS")).toMatchObject({ given: true, has: true });
  expect((await page("Ana", "DEVOPS")).has).toBe(true);
  expect(await db.auditLog.findFirst({ where: { targetId: ids.Ana!, action: "badge.given" } })).toMatchObject({ actorId: ids.Staff!, metadata: { badge: "DEVOPS", team: "Owls", sprint: 1, met: true } });
  expect(await decide("Ana")).toMatchObject({ status: 409 });
  // One that's taken away doesn't come back on the list by itself.
  expect(await changeBadge(db, { actorId: ids.Staff!, userId: ids.Ana!, change: { kind: "DEVOPS", give: false } })).toEqual({ ok: true });
  expect((await results("Ana")).filter(toDecide).map(({ role }) => role)).not.toContain("DEVOPS");
  // It doesn't say that it's given either, and staff can give it again.
  const devOps = async () => (await results("Ana")).find(({ role }) => role === "DEVOPS");
  expect(await devOps()).toMatchObject({ given: false, declined: true, has: false });
  expect(await decide("Ana")).toEqual({ ok: true });
  expect(await devOps()).toMatchObject({ given: true, declined: false, has: true });
});

it("takes a few words for one that wasn't met", async () => {
  await built(1, "failure");
  expect(await decide("Ana")).toMatchObject({ status: 422 });
  expect(await db.badge.count({ where: { userId: ids.Ana! } })).toBe(0);
  expect(await decide("Ana", { note: "The host was down" })).toEqual({ ok: true });
  expect(await db.auditLog.findFirst({ where: { targetId: ids.Ana!, action: "badge.given" } })).toMatchObject({ metadata: { met: false } });
});

it("leaves the list when it isn't for this sprint, and can still be given", async () => {
  await built(1, "success");
  const waiting = async () => (await results("Ana")).filter(toDecide).map(({ role }) => role);
  const listed = async (role: "ANY" | "DEVOPS" | "TPM") => (await listBadgeHolders(db, { manager: web, now: OVER, filters: { role } })).rows.filter(({ id }) => id === ids.Ana).flatMap(({ toGive }) => toGive.map((one) => one.role));
  expect(await waiting()).toContain("DEVOPS");
  expect(await listed("DEVOPS")).toEqual(["DEVOPS"]);
  expect(await listed("TPM")).toEqual([]);
  // In another track by now, they're for the staff of that one.
  const move = (track: "WEB_DEV" | "DATA_SCIENCE") => db.semesterTrack.updateMany({ where: { membership: { userId: ids.Ana! } }, data: { track } });
  await move("DATA_SCIENCE");
  const whileAway = await listed("DEVOPS");
  await move("WEB_DEV");
  expect(whileAway).toEqual([]);
  expect(await decide("Ana", { give: false })).toEqual({ ok: true });
  expect(await decide("Ana", { give: false })).toMatchObject({ status: 409 });
  expect(await waiting()).not.toContain("DEVOPS");
  expect(await listed("DEVOPS")).toEqual([]);
  expect(await decide("Ana")).toEqual({ ok: true });
  expect((await results("Ana")).find(({ role }) => role === "DEVOPS")).toMatchObject({ given: true, declined: false });
});

it("is only for the staff and instructors of the track, and for a role they had", async () => {
  await built(1, "success");
  expect(await decide("Ana", {}, { ...web, staffRoles: ["DATA_SCIENCE"] })).toMatchObject({ status: 404 });
  expect(await decide("Bo")).toMatchObject({ status: 404 });
  expect(await decide("Ana", {}, web, at(11))).toMatchObject({ status: 404 });
  expect((await listBadgeHolders(db, { manager: { ...web, staffRoles: ["DATA_SCIENCE"] }, now: OVER, filters: { role: "ANY" } })).rows.filter(({ id }) => id === ids.Ana)).toEqual([]);
  expect(await db.badge.count({ where: { userId: ids.Ana! } })).toBe(0);
});

it("doesn't count a role that was filled after the sprint's last class", async () => {
  await built(1, "success");
  const bo = (await db.teamMember.findFirstOrThrow({ where: { teamId, userId: ids.Bo! }, select: { id: true } })).id;
  const pick = (seen: string | null, now: Date) => pickRole(db, { actorId: ids.Bo!, teamId, sprint: 1, role: "DEVOPS", member: bo, seen }, now);
  await db.teamRole.deleteMany({ where: { teamId, role: "DEVOPS" } });
  expect(await pick(null, at(12))).toEqual({ ok: true });
  expect(await met("Bo", "DEVOPS")).toBe(false);
  expect((await page("Bo", "DEVOPS", at(12))).teams[0]).toMatchObject({ sprint: { sprint: 2 }, before: [{ sprint: 1, is: "not counted" }] });
  // The same pick right before it does count.
  await db.teamRole.deleteMany({ where: { teamId, role: "DEVOPS" } });
  expect(await pick(null, at(12, 19))).toEqual({ ok: true });
  expect(await met("Bo", "DEVOPS")).toBe(true);
});

it("has the sprint that's on only for their own page", async () => {
  await built(1, "success");
  const own = async (now: Date) => (await loadRoleResults(db, { userId: ids.Ana!, teamId }, now, { alsoNow: true })).find(({ role }) => role === "DEVOPS");
  expect(await own(at(4))).toMatchObject({ is: "on now", going: "You can still earn it. One good week is enough." });
  expect(await own(at(6))).toMatchObject({ is: "on now", going: "You have your good week." });
  expect(await own(OVER)).toMatchObject({ is: "met", going: null });
  expect(await results("Ana", at(6))).toEqual([]);
  // Not before it starts.
  expect(await own(new Date("2094-02-20T20:00:00Z"))).toBeUndefined();
});

it("ends at the next class when its last week has none", async () => {
  const classes = [{ week: 2, startsAt: at(-3) }, { week: 3, startsAt: at(5) }, { week: 5, startsAt: at(19) }];
  expect(sprintDates(TEAM_BADGES.WEB_DEV!.sprints, 1, classes)).toMatchObject({ weeks: [3, 4], until: at(19) });
  expect(sprintDates(TEAM_BADGES.WEB_DEV!.sprints, 1, classes.slice(0, 2))).toBeNull();
  // It's the second chance for DevOps too. Main was red in Week 3 and green in Week 5.
  const builds = [[4, false], [18, true]].map(([day, passed]) => ({ workflow: "7", sha: `sha-${day}`, passed: passed as boolean, scan: false, endedAt: at(day as number) }));
  const repo = { plans: new Map(), url: "https://github.com/owls/map", builds, alerts: [], pulls: [], reviews: [], shared: false, ownCommits: new Set<string>() };
  expect(roleOutcome(roleProgress("DEVOPS", repo, sprintDates(TEAM_BADGES.WEB_DEV!.sprints, 1, classes)!, at(20))!)).toBe("met");
});

it("waits for the next sprint's first class when only one was left", async () => {
  await built(10, "failure");
  await db.teamRole.updateMany({ where: { teamId, role: "DEVOPS" }, data: { pickedAt: at(6) } });
  const outcome = async (now: Date) => (await results("Ana", now)).find(({ role }) => role === "DEVOPS")!;
  expect(await outcome(at(13))).toMatchObject({ is: "waiting", checks: [{ is: "missed" }, { is: "open" }] });
  expect(toDecide(await outcome(at(13)))).toBe(false);
  await built(18, "success", { workflow_id: 7 });
  expect(await outcome(at(20))).toMatchObject({ is: "met", checks: [{ is: "missed" }, { is: "done" }] });
});

it("counts what's there when the semester has no dates yet", async () => {
  await built(1, "success");
  const dates = await db.semester.findUniqueOrThrow({ where: { id: SEMESTER }, select: { startsOn: true, endsOn: true } });
  await db.semester.update({ where: { id: SEMESTER }, data: { startsOn: null, endsOn: null } });
  try {
    expect((await page("Ana", "DEVOPS", at(11))).teams[0]!.progress!.checks[0]).toMatchObject({ is: "done" });
  } finally {
    await db.semester.update({ where: { id: SEMESTER }, data: dates });
  }
});

it("counts only runs of main itself that ended", async () => {
  await built(1, "success");
  await built(2, "failure", { head_branch: "a-branch" });
  await built(2, "failure", { event: "pull_request" });
  await built(2, "cancelled");
  await built(2, "failure", {}, "requested");
  await built(2, "failure", { path: "dynamic/dependabot/dependabot-updates" });
  expect(await met("Ana", "DEVOPS")).toBe(true);
});

it("takes a second try of a red run as the fix", async () => {
  await built(1, "failure", { id: 900 });
  expect((await page("Ana", "DEVOPS", at(4))).teams[0]!.progress!.checks[0]).toMatchObject({ is: "open" });
  await built(1, "success", { id: 900, run_attempt: 2, updated_at: at(1, 16).toISOString() });
  expect((await page("Ana", "DEVOPS", at(4))).teams[0]!.progress!.checks[0]).toMatchObject({ is: "so far" });
});

it("counts Security with a scan and no open alerts, and leaves alerts of other branches out", async () => {
  await built(1, "success");
  await alert("code_scanning_alert", "created", 1, { changed: 2 }, { ref: "refs/heads/main" });
  await alert("code_scanning_alert", "created", 2, { changed: 2 }, { ref: "refs/pull/4/merge" });
  await alert("dependabot_alert", "created", 1, { changed: 2 });
  expect(await db.gitHubAlert.count({ where: { repoId: String(REPO.id) } })).toBe(2);
  expect(await met("Ana", "SECURITY")).toBe(false);
  await alert("code_scanning_alert", "fixed", 1, { changed: 3, fixed: 3 }, { ref: "refs/heads/main" });
  // One that comes late doesn't open it again.
  await alert("code_scanning_alert", "created", 1, { changed: 2 }, { ref: "refs/heads/main" });
  expect(await met("Ana", "SECURITY")).toBe(false);
  await alert("dependabot_alert", "fixed", 1, { changed: 4, fixed: 4 });
  expect(await met("Ana", "SECURITY")).toBe(true);
});

it("shows how it's going only to the one with the role, and says what it can't count", async () => {
  await built(1, "success");
  const theirs = (await page("Bo", "DEVOPS", at(11))).teams[0]!;
  expect(theirs).toMatchObject({ holder: "Ana", yours: false, progress: null });
  expect((await page("Ana", "DEVOPS", at(11))).teams[0]!.progress).not.toBeNull();
  expect((await page("Ana", "PLATFORM", at(11))).teams[0]).toMatchObject({ yours: true, progress: null, not: expect.stringContaining("for teams that share a repo") });
  expect(await met("Ana", "PLATFORM")).toBe(false);
});

it("says whether the team's repo is missing, or only the app, and keeps the TPM's links", async () => {
  expect((await page("Ana", "DEVOPS", at(11))).teams[0]).toMatchObject({ not: expect.stringContaining("your repo doesn't have CTP's GitHub app"), helper: null });
  await db.team.update({ where: { id: teamId }, data: { repoUrl: null } });
  expect((await page("Ana", "DEVOPS", at(11))).teams[0]).toMatchObject({ not: expect.stringContaining("your team doesn't have a repo on the platform yet"), helper: null });
  // Also for the one that's only for teams that share a repo.
  expect((await page("Ana", "PLATFORM", at(11))).teams[0]!.not).toContain("your team doesn't have a repo");
  expect((await page("Bo", "TPM", at(11))).teams[0]!.helper).toEqual({ role: "TPM" });
  // The app never goes on a partner's repo, so its team doesn't hear that it's missing.
  const { id: partner } = await db.user.create({ data: { name: "Tomas", email: `tomas-${RUN}@ctp-test.example`, emailVerified: true, role: "EPL_PARTNER", partnerCohorts: { create: { cohortId } } } });
  try {
    await db.teamPartner.create({ data: { teamId, userId: partner, cohortId } });
    expect((await page("Ana", "DEVOPS", at(11))).teams[0]).toMatchObject({ yours: true, not: expect.stringMatching(/with an EPL partner.*CTP staff can still give the badge/), helper: null });
  } finally {
    await db.user.delete({ where: { id: partner } });
  }
});

it("counts Platform for reviews of shared code, by the labels on the pull requests", async () => {
  await db.team.update({ where: { id: teamId }, data: { repoLabels: ["module: admin"] } });
  const pull = (number: number, labels: string[], merged: number | null, more: object = {}) => send("pull_request", { action: "closed", pull_request: { number, title: "A change", labels: labels.map((name) => ({ name })), milestone: null, assignees: [], user: { id: PEOPLE.Bo }, closed_at: merged && at(merged).toISOString(), merged_at: merged && at(merged).toISOString(), merge_commit_sha: `merge-${number}`, updated_at: at(merged ?? 2).toISOString(), ...more } });
  const review = (id: number, number: number, day: number) => send("pull_request_review", { action: "submitted", review: { id: REPO.id + id, state: "approved", user: { id: PEOPLE.Ana }, submitted_at: at(day, 15).toISOString() }, pull_request: { number, user: { id: PEOPLE.Bo } } });
  await pull(20, ["shared code", "module: admin"], 9);
  await pull(21, ["module: admin"], 9);
  expect(await met("Ana", "PLATFORM")).toBe(false);
  await review(1, 20, 8);
  expect((await page("Ana", "PLATFORM", at(11))).teams[0]!.progress!.checks.map(({ is }) => is)).toEqual(["missed", "so far"]);
  await pull(22, [], 10, { body: `Reverts ${NAME}#20` });
  expect(await met("Ana", "PLATFORM")).toBe(false);
  await pull(22, [], 10, { body: "Something else", updated_at: at(11).toISOString() });
  expect(await met("Ana", "PLATFORM")).toBe(true);
});

it("shows who does what to the track's teachers and staff, and homework only to who may read it", async () => {
  await send("issues", { action: "closed", issue: { number: 1, title: "A map", labels: [{ name: "type: feature" }], milestone: null, assignees: [{ id: PEOPLE.Ana }], closed_at: at(9).toISOString(), updated_at: at(9).toISOString() } });
  const now = at(10);
  const viewer = (role: "FELLOW" | "TA" | null): HomeworkViewer => ({ userId: "x", places: role ? [{ role, sectionId, sectionName: "Friday", sectionSlug: "friday", cohortId, semesterId: SEMESTER, track: "WEB_DEV" }] : [] });
  const who = (role: "FELLOW" | "TA" | "STAFF", staffRoles: ("ADMIN" | "WEB_DEV" | "DATA_SCIENCE")[] = []) => ({ roles: [role], staffRoles, extraPermissions: [] });
  const here = async (...args: [HomeworkViewer, ReturnType<typeof who>]) => (await workPlaces(db, ...args, now)).filter(({ semesterId }) => semesterId === SEMESTER);
  expect(await here(viewer("FELLOW"), who("FELLOW"))).toEqual([]);
  expect(await here(viewer(null), who("STAFF", ["DATA_SCIENCE"]))).toEqual([]);
  const [place] = await here(viewer(null), who("STAFF", ["WEB_DEV"]));
  const staff = await loadTeamWork(db, place!, { viewer: viewer(null), section: null, week: null, now });
  expect(staff).toMatchObject({ homework: null, week: 4, teams: [{ name: "Owls", hasRepo: true, people: [{ name: "Ana", roles: ["DevOps", "Security", "Platform"], work: { closed: ["A map"], closedInSprint: 1 } }, { name: "Bo", roles: [], work: { closed: [] } }] }] });
  expect(await here(viewer("TA"), who("TA"))).toHaveLength(1);
  expect((await loadTeamWork(db, place!, { viewer: viewer("TA"), section: null, week: 3, now })).homework).toBe(2);
  // It was closed after Week 3's class.
  expect((await loadTeamWork(db, place!, { viewer: viewer("TA"), section: null, week: 3, now })).teams[0]!.people[0]!.work).toMatchObject({ closed: [], closedInSprint: 0 });
  // Its picks stay, and a team without a project has no roles to show.
  await db.team.updateMany({ where: { semesterId: SEMESTER, name: "Owls" }, data: { noProject: true, project: "", projectUrl: null, repoUrl: null } });
  const without = await loadTeamWork(db, place!, { viewer: viewer(null), section: null, week: null, now });
  expect(without.teams.find(({ name }) => name === "Owls")).toMatchObject({ noProject: true, hasRepo: false, people: [{ roles: [] }, { roles: [] }] });
});
