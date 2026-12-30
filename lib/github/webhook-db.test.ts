// GitHub's events against the local Postgres (DATABASE_URL), through the route: what's kept, what isn't, and what a team earns from it.

import "dotenv/config";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

// The real one makes the client of the Worker, which Node can't load.
const route = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/db", async (original) => ({ ...(await original<typeof import("../db")>()), withDb: (run: (db: unknown) => unknown) => run(route.db) }));

import { POST } from "@/app/api/github/webhook/route";

import { createNodeClient } from "../db-node";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import { loadOwnTeams } from "../team-badges/service";
import { forgetRepos } from "./store";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
route.db = db;
const RUN = randomUUID().slice(0, 8);
const COHORT = `github-${RUN}`;
const SECRET = "a-secret-for-this-test";
const NAME = `Owls-${RUN}/Study_Map`;
const REPO = { id: randomInt(1e9, 2e9), full_name: NAME };
const [APP, ANA, BO] = [randomInt(1e9, 2e9), randomInt(1e9, 2e9), randomInt(1e9, 2e9)];
const ids: Record<string, string> = {};
let teamId = "";
let sectionId = "";
let cohortId = "";
const at = (day: string) => new Date(`2094-03-${day}T20:00:00Z`);
/** Week 4's class is behind us, so Week 5 is due next. */
const now = at("10");

async function send(event: string, payload: object, { secret = SECRET, raw = JSON.stringify(payload) } = {}) {
  const signature = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
  return POST(new Request("https://platform.example/api/github/webhook", { method: "POST", body: raw, headers: { "x-github-event": event, "x-hub-signature-256": signature } }));
}
const about = (repository = REPO) => ({ installation: { id: APP }, repository });
const stone = (week: number, count: number, title = `Week ${week}`) => ({ number: week, title, open_issues: count, closed_issues: 0, updated_at: "2094-03-01T12:00:00Z" });
type Options = { week?: number | null; count?: number; closed?: string | null; updated?: string; labels?: string[]; who?: number[]; reason?: string; repo?: typeof REPO; action?: string; top?: object };
const issue = (number: number, { week = 5, count = 1, closed = null, updated = "09T10:00:00Z", labels = ["type: feature"], who = [ANA], reason, repo, action = "edited", top }: Options = {}) =>
  send("issues", { ...about(repo), action, ...(top && { milestone: top }), issue: { number, title: `Issue ${number}`, labels: labels.map((name) => ({ name })), milestone: week === null ? null : stone(week, count), assignees: who.map((id) => ({ id })), closed_at: closed && `2094-03-${closed}`, state_reason: reason ?? null, updated_at: `2094-03-${updated}` } });
const team = async (when = now) => (await loadOwnTeams(db, { userId: ids.Ana!, roles: ["FELLOW"], dropped: false }, when))[0]!;
const badges = async (when = now) => (await team(when)).badges.filter(({ badge }) => badge === "MILESTONE").map(({ week }) => week);
const DONE = { closed: "09T11:00:00Z", updated: "09T11:00:00Z" };

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } })).id;
  for (const [name, accountId] of [["Ana", ANA], ["Bo", BO]] as const) {
    const user = await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, role: "FELLOW", accounts: { create: { providerId: "github", accountId: String(accountId) } } } });
    ids[name] = user.id;
    await db.cohortMembership.create({ data: { userId: user.id, cohortId, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
  }
  const classes = ["2094-02-20", "2094-02-27", "2094-03-06", "2094-03-13", "2094-03-20"].map((day, index) => ({ week: index + 2, startsAt: new Date(`${day}T19:00:00Z`) }));
  sectionId = (await db.section.create({ data: { cohortId, semesterId: `${COHORT}:spring`, track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: classes } } })).id;
});
beforeEach(async () => {
  vi.stubEnv("GITHUB_APP_WEBHOOK_SECRET", SECRET);
  teamId = (await db.team.create({ data: { cohortId, semesterId: `${COHORT}:spring`, track: "WEB_DEV", name: "Owls", sectionId, repoUrl: `https://github.com/${NAME}`, members: { create: [ids.Ana!, ids.Bo!].map((userId) => ({ userId, joinedAt: at("01") })) } } })).id;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await db.team.deleteMany({ where: { cohortId } });
  await db.gitHubRepo.deleteMany({ where: { installationId: String(APP) } });
});
afterAll(async () => {
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

it("lets in only what GitHub signed", async () => {
  const code = async (answer: Promise<Response>) => (await answer).status;
  expect(await code(send("ping", {}))).toBe(200);
  expect(await code(send("ping", {}, { secret: "another" }))).toBe(401);
  expect(await code(send("ping", {}, { raw: "x".repeat(2 * 1024 * 1024 + 1) }))).toBe(413);
  expect(await code(send("ping", {}, { raw: "{" }))).toBe(400);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await code(send("issues", { action: "opened", issue: { title: "a private title" } }))).toBe(422);
  expect(JSON.stringify(log.mock.calls)).toContain("github.event.unreadable");
  expect(JSON.stringify(log.mock.calls)).not.toContain("private");
  log.mockRestore();
  vi.stubEnv("GITHUB_APP_WEBHOOK_SECRET", "");
  expect(await code(send("ping", {}, { secret: "" }))).toBe(404);
});

it("keeps nothing of a repo that isn't on a team, and says nothing about it", async () => {
  // An underscore stands for any letter in some searches.
  const other = { id: REPO.id + 1, full_name: NAME.replace("_", "x") };
  const answer = await issue(1, { repo: other });
  expect([answer.status, await answer.json()]).toEqual([200, { ok: true }]);
  await send("installation", { action: "created", installation: { id: APP }, repositories: [REPO, other] });
  expect((await db.gitHubRepo.findMany({ where: { installationId: String(APP) } })).map(({ fullName }) => fullName)).toEqual([NAME.toLowerCase()]);
  await issue(1);
  // An old event sent again, with the name from before the repo was renamed.
  await send("installation", { action: "created", installation: { id: APP }, repositories: [{ ...REPO, full_name: `${NAME}-before` }] });
  expect(await db.gitHubIssue.count({ where: { repoId: String(REPO.id) } })).toBe(1);
  // Staff take the repo off the team, and the next event clears it.
  await db.team.update({ where: { id: teamId }, data: { repoUrl: null } });
  await issue(1);
  expect(await db.gitHubIssue.count({ where: { repoId: String(REPO.id) } })).toBe(0);
});

it("keeps nothing of a repo whose team has an EPL partner", async () => {
  ids.Tess ??= (await db.user.create({ data: { name: "Tess", email: `Tess-${RUN}@ctp-test.example`, emailVerified: true, role: "EPL_PARTNER", partnerCohorts: { create: { cohortId } } } })).id;
  const link = (id: string) => db.teamPartner.create({ data: { teamId: id, userId: ids.Tess!, cohortId } });
  const kept = () => db.gitHubRepo.count({ where: { id: String(REPO.id) } });
  await issue(1);
  expect(await kept()).toBe(1);
  // From the next event on, and what was kept before goes too.
  await link(teamId);
  await issue(2);
  expect([await kept(), await db.gitHubIssue.count({ where: { repoId: String(REPO.id) } })]).toEqual([0, 0]);
  await send("installation", { action: "created", installation: { id: APP }, repositories: [REPO] });
  expect(await kept()).toBe(0);
  // Another team has the same repo, and no partner.
  await db.team.create({ data: { cohortId, semesterId: `${COHORT}:spring`, track: "WEB_DEV", name: "Larks", sectionId, repoUrl: `https://github.com/${NAME}.git` } });
  await issue(2);
  expect(await kept()).toBe(0);
  await db.teamPartner.deleteMany({ where: { teamId } });
  await issue(2);
  expect(await kept()).toBe(1);
  // GitHub's word that the app was installed clears it as well.
  await link(teamId);
  await send("installation", { action: "created", installation: { id: APP }, repositories: [REPO] });
  expect(await kept()).toBe(0);
});

it("forgets a repo when the app leaves it, and the badges stay", async () => {
  await issue(1, DONE);
  expect(await badges()).toEqual([5]);
  await send("installation_repositories", { action: "removed", installation: { id: APP }, repositories_added: [], repositories_removed: [REPO] });
  expect(await db.gitHubRepo.count({ where: { id: String(REPO.id) } })).toBe(0);
  expect(await team()).toMatchObject({ milestone: null, badges: [{ badge: "MILESTONE", week: 5 }] });
});

it("forgets what a closed sprint said about the features, when the app leaves the repo or its team gets an EPL partner", async () => {
  const where = { teamId_sprint: { teamId, sprint: 1 } };
  const data = { closedAt: now, featuresAll: 3, featuresDone: 2, featuresLeft: [7], goal: "Finish the map" };
  await db.teamSprint.create({ data: { teamId, sprint: 1, ...data } });
  const said = () => db.teamSprint.findUniqueOrThrow({ where, select: { closedAt: true, goal: true, featuresAll: true, featuresDone: true, featuresLeft: true } });
  const nothing = { closedAt: now, goal: "Finish the map", featuresAll: null, featuresDone: null, featuresLeft: [] };
  await issue(1);
  expect(await said()).toMatchObject(data);
  await send("installation_repositories", { action: "removed", installation: { id: APP }, repositories_added: [], repositories_removed: [REPO] });
  expect(await said()).toEqual(nothing);
  await db.teamSprint.update({ where, data });
  // While it's still theirs and nobody's partner has it, nothing goes.
  await db.$transaction((tx) => forgetRepos(tx, [`https://github.com/${NAME}`]));
  expect(await said()).toMatchObject(data);
  ids.Tess ??= (await db.user.create({ data: { name: "Tess", email: `Tess-${RUN}@ctp-test.example`, emailVerified: true, role: "EPL_PARTNER", partnerCohorts: { create: { cohortId } } } })).id;
  await db.teamPartner.create({ data: { teamId, userId: ids.Tess, cohortId } });
  await db.$transaction((tx) => forgetRepos(tx, [`https://github.com/${NAME}`]));
  expect(await said()).toEqual(nothing);
});

it("gives the badge when every planned feature is done", async () => {
  await issue(1, { ...DONE, count: 2 });
  await issue(2, { count: 2, who: [BO] });
  expect(await badges()).toEqual([]);
  const { milestone } = await team();
  expect(milestone).toMatchObject({ week: 5, unseen: false, behind: null, features: [{ title: "Issue 1", done: true, people: ["Ana"] }, { title: "Issue 2", done: false, people: ["Bo"] }], work: [{ closed: ["Issue 1"], open: [], closedInSprint: 1 }, { closed: [], open: ["Issue 2"], closedInSprint: 0 }] });
  // No numbers of anyone's account.
  expect(JSON.stringify(milestone)).not.toMatch(new RegExp(`${ANA}|${BO}|assigneeIds`));
  await issue(2, { ...DONE, count: 2 });
  expect(await badges()).toEqual([5]);
  // It stays when one opens again.
  await issue(2, { count: 2, updated: "09T12:00:00Z" });
  expect(await badges()).toEqual([5]);
});

it("has no badge for a week with nothing planned", async () => {
  await issue(1, { ...DONE, labels: ["type: chore"] });
  expect([await badges(), (await team()).milestone!.features]).toEqual([[], []]);
  await issue(1, { ...DONE, reason: "not_planned" });
  expect(await badges()).toEqual([]);
  // The milestone is there, and empty.
  await send("milestone", { ...about(), action: "created", milestone: stone(4, 0) });
  expect(await badges()).toEqual([]);
});

it("doesn't hold a feature that moved to a later week against anyone", async () => {
  await issue(1, { ...DONE, count: 2 });
  await issue(2, { count: 2 });
  // GitHub sends two events, and the count of the first can still have the old number. In both orders.
  const off = () => issue(2, { week: null, updated: "09T12:00:00Z", action: "demilestoned", top: stone(5, 2) });
  const on = () => issue(2, { week: 6, count: 1, updated: "09T12:00:00Z", action: "milestoned" });
  await on();
  await off();
  // The team sees that the week after has something planned.
  expect((await team()).milestone).toMatchObject({ week: 5, ahead: [{ week: 6, url: `https://github.com/${NAME.toLowerCase()}/milestone/6`, features: 1 }] });
  expect(await db.gitHubIssue.findFirst({ where: { repoId: String(REPO.id), number: 2 }, select: { milestone: true } })).toEqual({ milestone: 6 });
  expect(await badges()).toEqual([5]);
  await db.teamBadge.deleteMany({ where: { teamId } });
  await issue(2, { count: 2, updated: "09T13:00:00Z" });
  await issue(1, { ...DONE, updated: "09T13:00:00Z", count: 2 });
  expect(await badges()).toEqual([]);
});

it("waits while the milestone has issues from before the app", async () => {
  await issue(1, { ...DONE, count: 3 });
  expect([await badges(), (await team()).milestone!.unseen]).toEqual([[], true]);
  await issue(2, { ...DONE, count: 3 });
  await issue(3, { ...DONE, count: 3, labels: [] });
  expect([await badges(), (await team()).milestone!.unseen]).toEqual([[5], false]);
});

it("gives a week its badge when it's its turn, and also when it's finished late", async () => {
  await issue(1, { ...DONE, week: 6 });
  expect(await badges()).toEqual([]);
  expect(await badges(at("14"))).toEqual([6]);
  await issue(2, { week: 5 });
  expect((await team(at("14"))).milestone).toMatchObject({ week: 6, behind: { week: 5, features: ["Issue 2"] } });
  await issue(2, { week: 5, closed: "14T10:00:00Z", updated: "14T10:00:00Z" });
  expect(await badges(at("14"))).toEqual([5, 6]);
  // After the last class there's nothing to plan.
  expect((await team(at("21"))).milestone).toBeNull();
});

it("ignores an event that's older than what it has, and the same one twice", async () => {
  await issue(1, DONE);
  await issue(1);
  await issue(1, DONE);
  expect(await db.gitHubIssue.findMany({ where: { repoId: String(REPO.id) }, select: { closedAt: true } })).toEqual([{ closedAt: new Date("2094-03-09T11:00:00Z") }]);
});

it("follows a milestone's title and its end", async () => {
  await issue(1, DONE);
  await send("milestone", { ...about(), action: "edited", milestone: { ...stone(5, 1, "Later"), updated_at: "2094-03-02T12:00:00Z" } });
  expect(await badges()).toEqual([]);
  await send("milestone", { ...about(), action: "deleted", milestone: stone(5, 1) });
  expect(await db.gitHubIssue.findFirst({ where: { repoId: String(REPO.id) }, select: { milestone: true } })).toEqual({ milestone: null });
});

it("splits a repo that teams share by their labels", async () => {
  await db.team.update({ where: { id: teamId }, data: { repoLabels: ["module: admin"] } });
  await issue(1, { ...DONE, count: 2, labels: ["Type: Feature", "Module: Admin"] });
  await issue(2, { count: 2, labels: ["type: feature", "module: events"] });
  expect((await team()).milestone!.features.map(({ title }) => title)).toEqual(["Issue 1"]);
  expect(await badges()).toEqual([5]);
});

it("counts a pull request once for whoever reviewed it", async () => {
  await issue(1);
  const review = (id: number, pull: number, by: number, action = "submitted") => send("pull_request_review", { ...about(), action, review: { id: REPO.id + id, user: { id: by }, submitted_at: "2094-03-09T10:00:00Z" }, pull_request: { number: pull, user: { id: ANA } } });
  await review(1, 20, BO);
  await review(2, 20, BO);
  await review(3, 21, BO);
  await review(4, 22, ANA);
  expect((await team()).milestone!.work.map(({ reviewedInSprint }) => reviewedInSprint)).toEqual([0, 2]);
  await review(3, 21, BO, "dismissed");
  expect((await team()).milestone!.work[1]!.reviewedInSprint).toBe(1);
});

it("keeps a comment on someone else's pull request until it's deleted, and it earns nothing", async () => {
  await issue(1);
  const comment = (action: string) => send("issue_comment", { ...about(), action, issue: { number: 20, user: { id: ANA }, pull_request: {} }, comment: { id: REPO.id + 1, user: { id: BO, type: "User" }, created_at: "2094-03-09T10:00:00Z", body: "Nice" } });
  await comment("created");
  await comment("created");
  const kept = () => db.gitHubComment.findMany({ where: { repoId: String(REPO.id) }, select: { pull: true, authorId: true } });
  expect(await kept()).toEqual([{ pull: 20, authorId: String(BO) }]);
  expect((await team()).milestone!.work.map(({ reviewedInSprint }) => reviewedInSprint)).toEqual([0, 0]);
  await comment("deleted");
  expect(await kept()).toEqual([]);
});

it("knows that a pull request is ready now, and that its repo is private", async () => {
  const pull = (draft: boolean, hour: number) => send("pull_request", { ...about({ ...REPO, private: true } as typeof REPO), action: draft ? "opened" : "ready_for_review", pull_request: { number: 20, title: "Search", draft, milestone: null, closed_at: null, user: { id: ANA }, created_at: "2094-03-09T10:00:00Z", updated_at: `2094-03-09T${hour}:00:00Z` } });
  const now = () => db.gitHubIssue.findFirst({ where: { repoId: String(REPO.id), number: 20 }, select: { draft: true, repo: { select: { private: true } } } });
  await pull(true, 10);
  expect(await now()).toEqual({ draft: true, repo: { private: true } });
  await pull(false, 11);
  expect(await now()).toEqual({ draft: false, repo: { private: true } });
});

it("doesn't open a private repo for an old event from when it was public, and does once it's public again", async () => {
  const event = (isPrivate: boolean, changed: string | null, hour: number, number = 20) => send("issues", { ...about({ ...REPO, private: isPrivate, ...(changed && { updated_at: `2094-03-${changed}` }) } as typeof REPO), action: "edited", issue: { number, title: "Search", milestone: null, closed_at: null, updated_at: `2094-03-09T${hour}:00:00Z` } });
  const isPrivate = async () => (await db.gitHubRepo.findUniqueOrThrow({ where: { id: String(REPO.id) }, select: { private: true } })).private;
  await event(false, "08T10:00:00Z", 10);
  expect(await isPrivate()).toBe(false);
  await event(true, "09T11:00:00Z", 12, 21);
  expect(await isPrivate()).toBe(true);
  // The first one again, and one that doesn't say when.
  await event(false, "08T10:00:00Z", 10);
  await event(false, null, 10);
  expect(await isPrivate()).toBe(true);
  await event(false, "09T13:00:00Z", 14);
  expect(await isPrivate()).toBe(false);
});

it("ends up private when a public event and the first private one come at once", async () => {
  const issueOf = (isPrivate: boolean, number: number) => send("issues", { ...about({ ...REPO, private: isPrivate, updated_at: "2094-03-09T10:00:00Z" } as typeof REPO), action: "edited", issue: { number, title: "Search", milestone: null, closed_at: null, updated_at: "2094-03-09T10:00:00Z" } });
  const where = { id: String(REPO.id) };
  for (let again = 0; again < 5; again++) {
    // The repo is new, and then it's known already.
    await Promise.all([issueOf(false, 1), issueOf(true, 2)]);
    expect(await db.gitHubRepo.findUnique({ where, select: { private: true } })).toEqual({ private: true });
    await db.gitHubRepo.updateMany({ where, data: { private: false, privateAsOf: new Date("2094-03-08T10:00:00Z") } });
    await Promise.all([issueOf(true, 2), issueOf(false, 1)]);
    expect(await db.gitHubRepo.findUnique({ where, select: { private: true } })).toEqual({ private: true });
    await db.gitHubRepo.deleteMany({ where });
  }
});

it("stays private for an old public build, also when only a comment, a review or a build came since", async () => {
  const repo = (isPrivate: boolean, hour?: number) => about({ ...REPO, default_branch: "main", private: isPrivate, ...(hour && { updated_at: `2094-03-09T${hour}:00:00Z` }) } as typeof REPO);
  const build = (isPrivate: boolean, id: number, hour?: number) => send("workflow_run", { ...repo(isPrivate, hour), action: "completed", workflow_run: { id, workflow_id: 1, run_attempt: 1, name: "CI", path: ".github/workflows/ci.yml", event: "push", head_branch: "main", head_sha: "a1", conclusion: "success", updated_at: "2094-03-09T10:00:00Z" } });
  const since = {
    comment: () => send("issue_comment", { ...repo(true, 12), action: "created", issue: { number: 20, user: { id: ANA }, pull_request: {} }, comment: { id: REPO.id + 1, user: { id: BO, type: "User" }, created_at: "2094-03-09T12:00:00Z" } }),
    review: () => send("pull_request_review", { ...repo(true, 12), action: "submitted", review: { id: REPO.id + 2, state: "approved", user: { id: BO }, submitted_at: "2094-03-09T12:00:00Z" }, pull_request: { number: 20, user: { id: ANA } } }),
    build: () => build(true, 2, 12),
    "build without a time": () => build(true, 3),
  };
  const where = { id: String(REPO.id) };
  const isPrivate = async () => (await db.gitHubRepo.findUniqueOrThrow({ where, select: { private: true } })).private;
  for (const [what, come] of Object.entries(since)) {
    await build(false, 1, 10);
    expect(await isPrivate(), what).toBe(false);
    await come();
    expect(await isPrivate(), what).toBe(true);
    await build(false, 1, 10);
    expect(await isPrivate(), what).toBe(true);
    await db.gitHubRepo.deleteMany({ where });
  }
});

it("doesn't count a repo as public before an event says so with a time", async () => {
  await send("installation", { action: "created", installation: { id: APP }, repositories: [{ ...REPO, private: false }] });
  const kept = () => db.gitHubRepo.findUnique({ where: { id: String(REPO.id) }, select: { private: true, privateAsOf: true } });
  expect(await kept()).toEqual({ private: null, privateAsOf: null });
  await send("installation", { action: "created", installation: { id: APP }, repositories: [{ ...REPO, private: true }] });
  expect((await kept())!.private).toBe(true);
});

it("keeps that one issue waits for another, also in another team's repo, until that ends", async () => {
  const other = { id: REPO.id + 1, full_name: `Larks-${RUN}/meter` };
  const link = (action: string, by = other.id) => send("issue_dependencies", { ...about(), action, blocked_issue: { number: 1 }, blocking_issue: { number: 2 }, blocking_issue_repo: { id: by } });
  const kept = () => db.gitHubBlock.findMany({ where: { repoId: String(REPO.id) } });
  await issue(1);
  // Nothing about a repo that the platform doesn't know.
  await link("blocked_by_added");
  expect(await kept()).toEqual([]);
  await db.team.create({ data: { cohortId, semesterId: `${COHORT}:spring`, track: "WEB_DEV", name: "Larks", sectionId, repoUrl: `https://github.com/${other.full_name}` } });
  await issue(2, { repo: other });
  await link("blocked_by_added");
  await link("blocked_by_added");
  expect(await kept()).toEqual([{ repoId: String(REPO.id), number: 1, byRepoId: String(other.id), byNumber: 2 }]);
  await link("blocked_by_removed");
  expect(await kept()).toEqual([]);
  await link("blocked_by_added");
  await issue(2, { repo: other, action: "deleted" });
  expect(await kept()).toEqual([]);
});

it("keeps nothing of a partner's repo", async () => {
  await issue(1);
  expect(await db.gitHubRepo.count({ where: { id: String(REPO.id) } })).toBe(1);
  const partner = await db.user.create({ data: { name: "Tomas", email: `tomas-${RUN}@ctp-test.example`, role: "EPL_PARTNER" } });
  ids.Tomas = partner.id;
  await db.partnerCohort.create({ data: { userId: partner.id, cohortId } });
  await db.teamPartner.create({ data: { teamId, userId: partner.id, cohortId } });
  expect((await issue(1)).status).toBe(200);
  expect(await db.gitHubRepo.count({ where: { id: String(REPO.id) } })).toBe(0);
});
