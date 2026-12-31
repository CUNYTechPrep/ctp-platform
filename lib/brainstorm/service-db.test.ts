// Brainstorm against the local Postgres (DATABASE_URL), with a made-up AI. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AskRouter, RouterRequest } from "../ai/classroom-router";
import { createNodeClient } from "../db-node";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import { BRAINSTORM_HELP_NOTE } from "../homework/help-note";
import { lockFellow } from "../homework/hints";
import { soundsLikeTrouble } from "../homework/reply-rules";
import { ASKS_A_DAY, type Said } from "./shapes";
import { askWithTeam, loadBrainstorm } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const at = (date: string) => new Date(`2094-${date}T20:00:00Z`);
const now = at("03-10");
let slug = "";
let [cohortId, sharedId] = ["", ""];
let ids: Record<string, string> = {};
const slugs: string[] = [];
const repoId = (name: string) => `${name}-${slug}`;

beforeEach(async () => {
  ids = {};
  slug = `brainstorm-${randomUUID().slice(0, 8)}`;
  slugs.push(slug);
  const SPRING = `${slug}:spring`;
  cohortId = (await db.cohort.create({ data: { name: slug, ...twoSemesters(slug, { FALL: "2093-09-01", SPRING: "2094-01-25" }) } })).id;
  const classes = ["02-27", "03-06", "03-13", "03-20"].map((date, index) => ({ week: index + 3, startsAt: at(date) }));
  const { id: sectionId } = await db.section.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", name: "Friday", slug: "friday", classSessions: { create: classes } } });
  sharedId = (await db.sharedProject.create({ data: { cohortId, semesterId: SPRING, name: "Campus", about: "One map" } })).id;
  const { id: helpId } = await db.sharedProject.create({ data: { cohortId, semesterId: SPRING, kind: "HELP", name: "Review buddies", about: "A look at each other's" } });
  const person = async (name: string) => (ids[name] = (await db.user.create({ data: { name, email: `${name}-${slug}@ctp-test.example`, githubLogin: `${name}-${slug}`, emailVerified: true, role: "FELLOW" } })).id);
  for (const name of ["ana", "ben", "larry", "cat"]) {
    await person(name);
    await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(slug, { SPRING: "WEB_DEV" }) } });
  }
  for (const [name, members, shares, open] of [["owls", ["ana", "ben"], true, true], ["larks", ["larry"], true, true], ["cats", ["cat"], false, true]] as const) {
    ids[name] = (await db.team.create({ data: { cohortId, semesterId: SPRING, track: "WEB_DEV", sectionId, name, brainstorms: name !== "cats", northStar: `${name} star`, repoUrl: `https://github.com/${repoId(name)}/app`, shared: { create: [...(shares ? [{ sharedId, app: true }] : []), ...(name === "larks" ? [] : [{ sharedId: helpId }])] }, members: { create: members.map((member) => ({ userId: ids[member]!, joinedAt: at("02-01") })) } } })).id;
    await db.gitHubRepo.create({ data: { id: repoId(name), installationId: RUN, fullName: `${repoId(name)}/app`, private: !open, issues: { create: [{ number: 1, pull: false, title: `${name} issue`, labels: [], assigneeIds: [], changedAt: now }] } } });
  }
});
afterAll(async () => {
  await db.gitHubRepo.deleteMany({ where: { installationId: RUN } });
  await db.cohort.deleteMany({ where: { name: { in: slugs } } });
  await db.user.deleteMany({ where: { OR: slugs.map((one) => ({ email: { endsWith: `${one}@ctp-test.example` } })) } });
  await db.$disconnect();
});

const router = (json: object = { say: "Start small.", drafts: [] }, tokens = 100) => vi.fn<AskRouter>(async () => ({ ok: true, json: { in_trouble: false, ...json }, tokensIn: tokens, tokensOut: tokens / 5 }));
const sent = (ask: ReturnType<typeof router>) => (ask.mock.calls.at(-1)![0] as RouterRequest).messages.map(({ content }) => content).join("\n");
const hello: Said[] = [{ fromAi: false, text: "What about search?" }];
const askAs = (who: string, ask: AskRouter | null = router(), team = "owls", when = now, messages = hello) => askWithTeam(db, ask, { userId: ids[who]!, teamId: ids[team]!, messages, drafts: [] }, when);
const page = async (who: string) => (await loadBrainstorm(db, ids[who]!, null, true, now)).page;

describe("who has it", () => {
  it("is the fellows of a team whose staff turned it on, and nobody else", async () => {
    expect(await page("ana")).toMatchObject({ name: "owls", northStar: "owls star", left: ASKS_A_DAY, shares: ["larks"] });
    expect(await page("cat")).toBeNull();
    expect(await askAs("cat", router(), "cats")).toBeNull();
    expect(await askAs("larry")).toBeNull();
  });
  it("ends when they leave, when the team gets a partner, plans somewhere else or is switched off, and with the cohort", async () => {
    const ask = router();
    await db.teamMember.updateMany({ where: { userId: ids.ben! }, data: { leftAt: at("03-01") } });
    expect(await askAs("ben", ask)).toBeNull();
    for (const data of [{ plansHere: false }, { plansHere: true, brainstorms: false }]) {
      await db.team.update({ where: { id: ids.owls! }, data });
      expect([await page("ana"), await askAs("ana", ask)]).toEqual([null, null]);
    }
    await db.team.update({ where: { id: ids.owls! }, data: { brainstorms: true } });
    await db.partnerCohort.create({ data: { cohortId, userId: ids.larry! } });
    await db.teamPartner.create({ data: { teamId: ids.owls!, userId: ids.larry!, cohortId } });
    expect([await page("ana"), await askAs("ana", ask)]).toEqual([null, null]);
    await db.teamPartner.deleteMany({ where: { teamId: ids.owls! } });
    expect(await page("ana")).not.toBeNull();
    await db.cohort.update({ where: { id: cohortId }, data: { endsOn: at("03-05") } });
    expect([await page("ana"), await askAs("ana", ask)]).toEqual([null, null]);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("a question", () => {
  it("goes to the AI with the North Star and the issues, and without a name", async () => {
    const ask = router();
    expect(await askAs("ana", ask)).toEqual({ ai: "answered", say: "Start small.", drafts: [], leftOut: 0, left: ASKS_A_DAY - 1 });
    for (const part of ["owls star", "owls issue", "(from larks): larks issue", "What about search?"]) expect(sent(ask)).toContain(part);
    for (const never of ["ana", ids.ana!, "@", "cats issue", "larks star"]) expect(sent(ask)).not.toContain(never);
  });
  it("shows where to get help when the AI notices what the word list doesn't", async () => {
    const said = "I don't see the point of being here anymore";
    expect(soundsLikeTrouble(said)).toBe(false);
    const ask = router({ in_trouble: true, say: "Which part of the map?", drafts: [] });
    expect(await askAs("ana", ask, "owls", now, [{ fromAi: false, text: said }])).toEqual({ ai: "help", help: BRAINSTORM_HELP_NOTE });
    expect(BRAINSTORM_HELP_NOTE).toContain("988");
    // Only the tokens stay, like after any answer.
    expect(await db.brainstormAsk.findMany({ where: { teamId: ids.owls! }, select: { tokensIn: true } })).toEqual([{ tokensIn: 100 }]);
  });
  it("takes someone's account before their team, so it can't get stuck with what else locks both", async () => {
    let hold = () => {};
    const held = new Promise<void>((done) => (hold = done));
    let locked = () => {};
    const ready = new Promise<void>((done) => (locked = done));
    const other = db.$transaction(async (tx) => {
      await lockFellow(tx, ids.ana!);
      locked();
      await held;
      // It would wait forever if the question had the team already.
      await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${ids.owls!} FOR UPDATE`;
    });
    await ready;
    const answer = askAs("ana");
    await vi.waitFor(async () => expect(await db.$queryRaw`SELECT 1 FROM "pg_locks" WHERE NOT "granted"`).not.toEqual([]));
    hold();
    await other;
    expect(await answer).toMatchObject({ ai: "answered" });
  });
  it("leaves nothing but the tokens, and not whose they are", async () => {
    await askAs("ana");
    const [row] = await db.brainstormAsk.findMany({ where: { teamId: ids.owls! } });
    expect(Object.keys(row!).sort()).toEqual(["createdAt", "id", "teamId", "tokensCached", "tokensIn", "tokensOut", "tokensStored"]);
    expect(row).toMatchObject({ tokensIn: 100, tokensOut: 20 });
    // The next person starts fresh.
    const ask = router();
    await askAs("ben", ask, "owls", now, [{ fromAi: false, text: "Hi" }]);
    expect(sent(ask)).not.toContain("What about search?");
  });
  it("never shows the AI an issue of another team's private repo", async () => {
    await db.gitHubRepo.update({ where: { id: repoId("larks") }, data: { private: true } });
    const ask = router();
    await askAs("ana", ask);
    expect(sent(ask)).not.toContain("larks issue");
    expect((await page("ana"))!.issues.map(({ title }) => title)).toEqual(["owls issue"]);
  });
  it("has nothing of a team that they only help", async () => {
    const ask = router();
    await askAs("ana", ask);
    expect(sent(ask)).toContain("larks issue");
    expect(sent(ask)).not.toContain("cats");
    expect(await page("ana")).toMatchObject({ shares: ["larks"], issues: [{ title: "owls issue" }, { title: "larks issue" }] });
  });
  it("names what an open issue waits for", async () => {
    await db.gitHubBlock.create({ data: { repoId: repoId("owls"), number: 1, byRepoId: repoId("larks"), byNumber: 1 } });
    const ask = router();
    await askAs("ana", ask);
    expect(sent(ask)).toMatch(/I1 \(blocked by I2\): owls issue/);
  });
  it("doesn't cost the team one when no answer came", async () => {
    expect(await askAs("ana", vi.fn<AskRouter>(async () => ({ ok: false, reason: "unavailable" }) as never))).toEqual({ ai: "no answer", left: ASKS_A_DAY });
    expect(await askAs("ana", router({ nonsense: true }))).toEqual({ ai: "no answer", left: ASKS_A_DAY - 1 });
    // An answer that came without a count of its tokens is one too.
    expect(await askAs("ana", router(undefined, 0))).toMatchObject({ ai: "answered", left: ASKS_A_DAY - 2 });
    expect(await askAs("ana", null)).toEqual({ ai: "off", left: null });
  });
  it("stops at the team's limit, also when two take the last one, and starts over the next day", async () => {
    await db.brainstormAsk.createMany({ data: Array.from({ length: ASKS_A_DAY - 1 }, () => ({ teamId: ids.owls!, tokensIn: 1, createdAt: now })) });
    const both = await Promise.all([askAs("ana"), askAs("ben")]);
    expect(both.map((one) => one!.ai).sort()).toEqual(["answered", "out"]);
    expect((await page("ana"))!.left).toBe(0);
    expect(await askAs("ana", router(), "owls", at("03-12"))).toMatchObject({ ai: "answered", left: ASKS_A_DAY - 1 });
  });
});
