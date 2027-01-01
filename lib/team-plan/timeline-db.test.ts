// Who sees which features on a timeline, against the local Postgres (DATABASE_URL). Fixtures have a per-run suffix and are
// removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import { clashesOf, waitLines } from "./clashes";
import { loadPlaceTimeline, loadSharedTimelines, loadTeamWaits } from "./load-timeline";
import type { Timeline } from "./timeline";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const COHORT = `timeline-${RUN}`;
const SPRING = `${COHORT}:spring`;
const at = (date: string) => new Date(`2094-${date}T20:00:00Z`);
const now = at("03-10");
const ids: Record<string, string> = {};
let [cohortId, sectionId] = ["", ""];
const repo = (name: string) => `${name}-${RUN}`;

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } })).id;
  const classes = ["02-20", "02-27", "03-06", "03-13", "03-20", "03-27"].map((date, index) => ({ week: index + 2, startsAt: at(date) }));
  sectionId = (await db.section.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: classes } } })).id;
  const shared = await db.sharedProject.create({ data: { cohortId, semesterId: SPRING, name: "Campus", about: "One map" } });
  const help = await db.sharedProject.create({ data: { cohortId, semesterId: SPRING, kind: "HELP", name: "Review buddies", about: "A look at each other's" } });
  for (const [name, open] of [["owls", true], ["larks", true], ["boats", false], ["cats", true]] as const) {
    const user = await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, role: "FELLOW" } });
    ids[name] = user.id;
    await db.cohortMembership.create({ data: { userId: user.id, cohortId, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
    const team = await db.team.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", sectionId, name, repoUrl: `https://github.com/${repo(name)}/app`, shared: { create: [...(name !== "cats" ? [{ sharedId: shared.id, app: true }] : []), ...(name === "cats" || name === "owls" ? [{ sharedId: help.id }] : [])] }, members: { create: [{ userId: user.id, joinedAt: at("02-01") }] } } });
    ids[`team-${name}`] = team.id;
    await db.gitHubRepo.create({
      data: {
        id: repo(name), installationId: RUN, fullName: `${repo(name)}/app`, private: !open,
        milestones: { create: [{ number: 1, week: 4, issues: 1, changedAt: now }, { number: 2, week: 5, issues: 1, changedAt: now }] },
        issues: { create: [1, 2].map((number) => ({ number, pull: false, title: `${name} ${number}`, labels: ["type: feature"], milestone: number, assigneeIds: ["1"], openedAt: at("02-21"), changedAt: now })) },
      },
    });
  }
});
beforeEach(async () => {
  await db.gitHubBlock.deleteMany({ where: { repoId: { endsWith: RUN } } });
});
afterAll(async () => {
  await db.gitHubRepo.deleteMany({ where: { installationId: RUN } });
  await db.cohort.deleteMany({ where: { name: COHORT } });
  await db.user.deleteMany({ where: { email: { endsWith: `${RUN}@ctp-test.example` } } });
  await db.$disconnect();
});

const link = (from: string, number: number, by: string, byNumber: number) => db.gitHubBlock.create({ data: { repoId: repo(from), number, byRepoId: repo(by), byNumber } });
const names = ({ teams }: Timeline) => Object.fromEntries(teams.map(({ name, is, features }) => [name, is === "shown" ? features.map(({ title, state }) => `${title} ${state}`) : is]));
const lines = ({ waits }: Timeline) => waitLines(waits).map(({ parts }) => parts.map(({ text }) => text).join(""));
const mine = async (who: string) => (await loadSharedTimelines(db, ids[who]!, now)).map(({ timeline }) => timeline);

it("shows a fellow the teams of their project, and nothing that's in another team's private repo", async () => {
  await link("owls", 2, "larks", 1);
  await link("owls", 1, "boats", 1);
  await link("boats", 2, "owls", 2);
  const [timeline] = await mine("owls");
  expect(names(timeline!)).toEqual({ owls: ["owls 1 late", "owls 2 open"], larks: ["larks 1 late", "larks 2 open"], boats: "private" });
  expect(lines(timeline!)).toEqual(["owls 2 can't start until larks finishes larks 1. That's late: it was due Mar 6.", "owls 1 (owls) waits for something in the private repo of boats."]);
  expect(JSON.stringify(timeline)).not.toContain("boats 1");
  expect(JSON.stringify(timeline)).not.toContain("boats 2");
  // Those who are on it see their own.
  expect(names((await mine("boats"))[0]!).boats).toEqual(["boats 1 late", "boats 2 open"]);
});

it("warns both teams, and says nothing of a private repo to either side", async () => {
  await link("owls", 2, "larks", 2);
  await link("larks", 2, "boats", 2);
  await link("boats", 2, "owls", 2);
  const sprint = { from: at("03-06"), until: at("03-20") };
  const says = async (name: string) => {
    const { clashes, waits } = clashesOf(await loadTeamWaits(db, ids[`team-${name}`]!, now), { id: ids[`team-${name}`]!, you: true }, sprint);
    return [...clashes.map(({ line }) => line), ...waits].map(({ parts }) => parts.map(({ text }) => text).join(""));
  };
  expect(await says("owls")).toEqual(["You can't start owls 2 until larks finishes larks 2, and both are due Mar 13."]);
  expect(await says("larks")).toEqual(["owls can't start owls 2 until you finish larks 2, and both are due Mar 13.", "larks 2 waits for something in the private repo of boats. The platform can't tell when that's due, so ask them."]);
  // The team with the private repo sees its own, and what the others may be asked about.
  expect(await says("boats")).toEqual(["You can't start boats 2 until owls finishes owls 2, and both are due Mar 13.", "larks can't start larks 2 until you finish boats 2, and both are due Mar 13."]);
  expect(JSON.stringify(await loadTeamWaits(db, ids["team-owls"]!, now))).not.toContain("boats 2");
  // One that isn't connected hears nothing.
  expect(await loadTeamWaits(db, ids["team-cats"]!, now)).toEqual([]);
});

it("finds two features of one team without an app", async () => {
  await link("cats", 1, "cats", 2);
  await db.gitHubIssue.updateMany({ where: { repoId: repo("cats"), number: 1 }, data: { milestone: 2 } });
  try {
    const says = async () => waitLines(await loadTeamWaits(db, ids["team-cats"]!, now)).map(({ parts }) => parts.map(({ text }) => text).join(""));
    const line = ["cats 1 can't start until cats finishes cats 2, and both are due Mar 13."];
    expect(await says()).toEqual(line);
    // A bug can wait too.
    await db.gitHubIssue.updateMany({ where: { repoId: repo("cats"), number: 1 }, data: { labels: ["type: bug"] } });
    expect(await says()).toEqual(line);
  } finally {
    await db.gitHubIssue.updateMany({ where: { repoId: repo("cats"), number: 1 }, data: { milestone: 1, labels: ["type: feature"] } });
  }
});

it("has nothing for someone whose team only helps another, or who left the team", async () => {
  expect(await mine("cats")).toEqual([]);
  const member = { teamId: ids["team-larks"]!, userId: ids.larks! };
  await db.teamMember.updateMany({ where: member, data: { leftAt: at("03-09") } });
  expect(await mine("larks")).toEqual([]);
  await db.teamMember.updateMany({ where: member, data: { leftAt: null } });
});

it("shows whoever looks after the track all of its teams, and leaves out a link once a feature is done", async () => {
  await link("cats", 2, "boats", 1);
  const place = { id: "x", name: "Spring", cohortId, semesterId: SPRING, track: "WEB_DEV" } as unknown as Parameters<typeof loadPlaceTimeline>[1];
  const load = async () => (await loadPlaceTimeline(db, place, null, now)).timeline;
  // One without a project has nothing to show here.
  await db.team.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", name: "resting", noProject: true } });
  expect(Object.keys(names(await load()))).toEqual(["boats", "cats", "larks", "owls"]);
  expect(lines(await load())).toEqual(["cats 2 can't start until boats finishes boats 1. That's late: it was due Mar 6."]);
  await db.gitHubIssue.updateMany({ where: { repoId: repo("boats"), number: 1 }, data: { closedAt: now } });
  expect(lines(await load())).toEqual([]);
  await db.gitHubIssue.updateMany({ where: { repoId: repo("boats"), number: 1 }, data: { closedAt: null } });
  // One section has its own teams and days, and what its features wait for.
  const classes = ["02-17", "02-24", "03-03", "03-10", "03-17", "03-24"].map((date, index) => ({ week: index + 2, startsAt: at(date) }));
  const tuesday = await db.section.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", name: "Tuesday", slug: "tuesday", classSessions: { create: classes } } });
  // It has the repo of the boats too, so the features are theirs as much.
  await db.team.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", sectionId: tuesday.id, name: "yaks", repoUrl: `https://github.com/${repo("boats")}/app` } });
  const { timeline } = await loadPlaceTimeline(db, place, tuesday.id, now);
  expect(Object.keys(names(timeline))).toEqual(["yaks"]);
  expect(timeline.sprints[0]!.until).toEqual(at("03-03"));
  // And its own days, also in what waits for them.
  expect(lines(timeline)).toEqual(["cats 2 can't start until yaks finishes boats 1. That's late: it was due Mar 3."]);
});
