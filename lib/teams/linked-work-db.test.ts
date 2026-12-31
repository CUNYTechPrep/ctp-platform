// What a team sees of the teams it's connected with, and what a review there is for whoever wrote it, against the local Postgres
// (DATABASE_URL). Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import { checkPulls } from "../github/pull-checks";
import { NO_CLAIMS } from "../homework/entry";
import { loadEntryActivity } from "../homework/entry-activity";
import { loadOwnTeams } from "../team-badges/service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `linked-${RUN}`;
const SPRING = `${COHORT}:spring`;
const at = (date: string) => new Date(`2094-${date}T20:00:00Z`);
const now = at("03-10");
const ids: Record<string, string> = {};
let [cohortId, sectionId, helpId, appId] = ["", "", "", ""];
const repo = (name: string) => `${name}-${RUN}`;
const address = (name: string) => `https://github.com/${repo(name)}/app`;
const account = (name: string) => `account-${name}-${RUN}`;

/** Number, title, and what's different from an open one without a review. */
type Pull = [number, string, { draft?: boolean; closedAt?: Date; labels?: string[]; authorId?: string }?];
const PULLS: Pull[] = [[1, "A draft", { draft: true }], [2, "Has a review"], [3, "Waits"], [4, "Closed", { closedAt: at("03-08") }], [5, "Waits too"]];
const addRepo = (name: string, more: { private?: boolean; pulls?: Pull[] } = {}) =>
  db.gitHubRepo.create({
    data: {
      id: repo(name), installationId: RUN, fullName: `${repo(name)}/app`, private: more.private ?? false,
      issues: { create: (more.pulls ?? PULLS).map(([number, title, pull = {}]) => ({ number, pull: true, title: `${name}: ${title}`, labels: [], assigneeIds: [], authorId: account(name), openedAt: at("03-07"), changedAt: now, ...pull })) },
      ...(name === "larks" && { reviews: { create: [{ id: `${name}-${RUN}`, pull: 2, reviewerId: account("owls"), submittedAt: at("03-08") }] } }),
    },
  });
const connect = (names: string[], kind: "HELP" | "APP" = "HELP") => db.sharedProjectTeam.createMany({ data: names.map((name) => ({ sharedId: kind === "APP" ? appId : helpId, teamId: ids[`team-${name}`]!, semesterId: SPRING, app: kind === "APP" ? true : null })) });
const disconnect = () => db.sharedProjectTeam.deleteMany({ where: { semesterId: SPRING } });

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } })).id;
  const classes = ["02-20", "02-27", "03-06", "03-13", "03-20"].map((date, index) => ({ week: index + 2, startsAt: at(date) }));
  sectionId = (await db.section.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: classes } } })).id;
  helpId = (await db.sharedProject.create({ data: { cohortId, semesterId: SPRING, kind: "HELP", name: "Review buddies", about: "A look at each other's projects" } })).id;
  appId = (await db.sharedProject.create({ data: { cohortId, semesterId: SPRING, name: "Campus", about: "One map" } })).id;
  ids.partner = (await db.user.create({ data: { name: "Partner", email: `partner-${RUN}@ctp-test.example`, emailVerified: true, role: "EPL_PARTNER", partnerCohorts: { create: { cohortId } } } })).id;
  for (const name of ["owls", "larks", "boats"]) {
    ids[name] = (await db.user.create({ data: { name: `Person of ${name}`, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, role: "FELLOW", accounts: { create: { providerId: "github", accountId: account(name) } } } })).id;
    await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
  }
});
beforeEach(async () => {
  await db.gitHubRepo.deleteMany({ where: { installationId: RUN } });
  await db.team.deleteMany({ where: { cohortId } });
  for (const name of ["owls", "larks", "boats"]) {
    ids[`team-${name}`] = (await db.team.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", sectionId, name, project: `Project of ${name}`, repoUrl: address(name), members: { create: [{ userId: ids[name]!, joinedAt: at("02-01") }] } } })).id;
  }
});
afterAll(async () => {
  await db.gitHubRepo.deleteMany({ where: { installationId: RUN } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { email: { endsWith: `${RUN}@ctp-test.example` } } });
  await db.$disconnect();
});

const team = async (who: string) => (await loadOwnTeams(db, { userId: ids[who]!, roles: ["FELLOW"], dropped: false }, now))[0]!;
const linked = async (who: string) => (await team(who)).help.flatMap(({ teams }) => teams);
const gitHub = async (who: string) => {
  const place = { sectionId, sectionName: "Friday", sectionSlug: "friday", cohortId, semesterId: SPRING, track: "WEB_DEV" as const };
  return (await loadEntryActivity(db, { place, userId: ids[who]!, week: 4, now })).gitHub;
};

it("shows a connected team's open pull requests, those without a review first and drafts last, and nobody's name", async () => {
  await addRepo("larks");
  await connect(["owls", "larks"]);
  const theirs = await linked("owls");
  expect(theirs).toMatchObject([{ name: "larks", project: "Project of larks", repoUrl: address("larks"), is: "shown", open: 4 }]);
  expect(theirs[0]!.pulls.map(({ title, draft, reviewed }) => [title, draft, reviewed])).toEqual([["larks: Waits", false, false], ["larks: Waits too", false, false], ["larks: Has a review", false, true], ["larks: A draft", true, false]]);
  expect(Object.keys(theirs[0]!.pulls[0]!).sort()).toEqual(["draft", "number", "reviewed", "title", "url"]);
  for (const hidden of ["Person of", account("larks"), account("owls"), ids.larks!]) expect(JSON.stringify(theirs)).not.toContain(hidden);
});

it("has the app and the teams that it helps apart, with each team's pull requests once", async () => {
  await addRepo("larks");
  await addRepo("boats", { pulls: [[1, "Theirs"]] });
  await connect(["owls", "larks"], "APP");
  await connect(["owls", "larks", "boats"]);
  const { app, help } = await team("owls");
  expect(app).toMatchObject({ name: "Campus", others: [{ name: "larks" }], teams: [{ name: "larks", open: 4 }] });
  expect(help).toMatchObject([{ name: "Review buddies", others: [{ name: "boats" }, { name: "larks" }], teams: [{ name: "boats", open: 1 }] }]);
  expect(help[0]!.teams).toHaveLength(1);
  // The boats only help them.
  expect(await team("boats")).toMatchObject({ app: null, help: [{ teams: [{ name: "larks" }, { name: "owls" }] }] });
});

it("shows ten at most, and says how many there are", async () => {
  await addRepo("larks", { pulls: Array.from({ length: 12 }, (_, index): Pull => [index + 10, `Number ${index + 10}`]) });
  await connect(["owls", "larks"]);
  const [larks] = await linked("owls");
  expect(larks!.open).toBe(12);
  expect(larks!.pulls.map(({ number }) => number)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
});

it("has nothing for a team that isn't connected, or isn't anymore", async () => {
  await addRepo("larks");
  expect(await linked("owls")).toEqual([]);
  await connect(["owls", "larks"]);
  expect(await linked("boats")).toEqual([]);
  expect(await linked("owls")).toHaveLength(1);
  await disconnect();
  expect([await linked("owls"), await linked("larks")]).toEqual([[], []]);
});

it("keeps a private repo's link and titles with its team, unless the teams share the repo", async () => {
  await addRepo("larks", { private: true });
  await connect(["owls", "larks", "boats"]);
  await db.team.update({ where: { id: ids["team-boats"]! }, data: { repoUrl: `${address("larks")}.git` } });
  const theirs = (await linked("owls")).find(({ name }) => name === "larks")!;
  expect(theirs).toMatchObject({ is: "private", repoUrl: null, pulls: [], open: 0 });
  expect(JSON.stringify(theirs)).not.toContain("larks: ");
  expect(JSON.stringify(theirs)).not.toContain("github.com");
  expect((await linked("boats")).find(({ name }) => name === "larks")).toMatchObject({ is: "shown", open: 4 });
});

it("shows only the ones with the other team's label in a repo that both have", async () => {
  await addRepo("larks", { pulls: [[1, "Ours", { labels: ["module: owls"] }], [2, "Theirs", { labels: ["module: larks"] }]] });
  await db.team.update({ where: { id: ids["team-owls"]! }, data: { repoUrl: address("larks"), repoLabels: ["module: owls"] } });
  await db.team.update({ where: { id: ids["team-larks"]! }, data: { repoLabels: ["module: larks"] } });
  await connect(["owls", "larks"]);
  expect((await linked("owls"))[0]!.pulls.map(({ title }) => title)).toEqual(["larks: Theirs"]);
});

it("has the link alone without the app, also for a team that plans somewhere else or has no repo", async () => {
  await connect(["owls", "larks", "boats"]);
  await db.team.update({ where: { id: ids["team-larks"]! }, data: { plansHere: false } });
  await db.team.update({ where: { id: ids["team-boats"]! }, data: { repoUrl: null } });
  expect(await linked("owls")).toMatchObject([{ name: "boats", is: "none", repoUrl: null, pulls: [] }, { name: "larks", is: "none", repoUrl: address("larks"), pulls: [] }]);
});

it("shows no pull requests of teams with an EPL partner, and nothing at all once the partners differ", async () => {
  await addRepo("larks");
  await connect(["owls", "larks"]);
  const partner = (name: string) => ({ teamId: ids[`team-${name}`]!, userId: ids.partner!, cohortId });
  await db.teamPartner.createMany({ data: [partner("owls"), partner("larks")] });
  expect(await linked("owls")).toMatchObject([{ name: "larks", is: "none", pulls: [], open: 0 }]);
  expect(await gitHub("owls")).toBeNull();
  await db.teamPartner.deleteMany({ where: { teamId: ids["team-owls"]! } });
  expect(await linked("owls")).toEqual([]);
});

it("puts a review for a connected team next to the reviewer's own entry, also in a private repo, for as long as they're connected", async () => {
  await addRepo("larks", { private: true });
  await addRepo("owls", { pulls: [[7, "Our own"]] });
  await db.gitHubComment.create({ data: { id: `comment-${RUN}`, repoId: repo("larks"), pull: 3, authorId: account("owls"), at: at("03-08") } });
  // Not connected yet, so only their own team's repo is looked at.
  expect(await gitHub("owls")).toMatchObject({ created: [{ title: "owls: Our own" }], reviewed: [], commented: [] });
  await connect(["owls", "larks"]);
  const link = `${address("larks")}/pull/2`;
  expect(await gitHub("owls")).toEqual({ created: [expect.objectContaining({ title: "owls: Our own" })], reviewed: [{ link, number: 2, title: "larks: Has a review", state: "open", isPrivate: true }], commented: [] });
  // The other team doesn't get to see who reviewed what.
  expect((await gitHub("larks"))!.reviewed).toEqual([]);
  // It isn't in the counts of their own team's page.
  expect((await team("owls")).milestone!.work).toMatchObject([{ reviewedInSprint: 0 }]);
  await disconnect();
  expect((await gitHub("owls"))!.reviewed).toEqual([]);
  // One that they linked in an entry still says that they reviewed it.
  const [checks] = await checkPulls(db, ids.owls!, [{ ...NO_CLAIMS, collaboration: { text: "Their page", link } }]);
  expect(checks!.collaboration).toMatchObject({ theirs: false, reviewed: true, isPrivate: true });
});

it("finds a review there also when their own team's repo doesn't have the app", async () => {
  await addRepo("larks");
  expect(await gitHub("owls")).toBeNull();
  await connect(["owls", "larks"]);
  expect((await gitHub("owls"))!.reviewed.map(({ title }) => title)).toEqual(["larks: Has a review"]);
});
