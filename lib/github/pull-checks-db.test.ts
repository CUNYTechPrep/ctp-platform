// What a reader is told about a linked pull request, against the local Postgres, with fixtures of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { NO_CLAIMS } from "../homework/entry";
import { checkPulls, pullIn } from "./pull-checks";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const REPO = `owls-${RUN}/map`;
const at = new Date("2027-02-20T15:00:00Z");
let [ana, bo] = ["", ""];

beforeAll(async () => {
  const make = async (name: string, accountId: string | null) => (await db.user.create({ data: { name, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, ...(accountId ? { accounts: { create: { id: `${name}-${RUN}`, providerId: "github", accountId } } } : {}) } })).id;
  [ana, bo] = [await make("ana", `7${RUN}`), await make("bo", null)];
  const pull = (number: number, more = {}) => ({ number, pull: true, title: "Search", labels: [], assigneeIds: [], changedAt: at, authorId: `7${RUN}`, closes: true, ...more });
  await db.gitHubRepo.create({ data: { id: RUN, installationId: RUN, fullName: REPO, private: true, reviews: { create: [2, 1, 7].map((number) => ({ id: `${RUN}-${number}`, pull: number, reviewerId: `7${RUN}`, submittedAt: at })) }, issues: { create: [pull(1, { closedAt: at, mergeSha: "a" }), pull(2, { authorId: "8", closes: false }), pull(3, { closedAt: at, closes: null }), { ...pull(4), pull: false }, pull(5, { authorId: null }), pull(6, { draft: true }), pull(7, { authorId: null }), pull(8, { authorId: "8" }), pull(10, { authorId: null })] }, comments: { create: [8, 10].map((number) => ({ id: `${RUN}-${number}`, pull: number, authorId: `7${RUN}`, at })) } } });
});
afterAll(async () => {
  await db.gitHubRepo.deleteMany({ where: { id: RUN } });
  await db.user.deleteMany({ where: { id: { in: [ana, bo] } } });
  await db.$disconnect();
});

const on = async (number: number, { who = ana, repo = REPO } = {}) => (await checkPulls(db, who, [{ ...NO_CLAIMS, execution: { text: "Search", link: `https://github.com/${repo}/pull/${number}` } }]))[0]!.execution;

it("knows whose it is, whether it's merged and whether it closes an issue", async () => {
  expect(await on(1, { repo: REPO.toUpperCase() })).toEqual({ theirs: true, state: "merged", reviewed: false, commented: false, isPrivate: true, closes: true });
  expect(await on(2)).toEqual({ theirs: false, state: "open", reviewed: true, commented: false, isPrivate: true, closes: false });
  expect(await on(3)).toEqual({ theirs: true, state: "closed", reviewed: false, commented: false, isPrivate: true, closes: null });
  expect(await on(6)).toMatchObject({ state: "draft" });
  // Nobody can review their own, so it's someone else's even when we don't know whose.
  expect(await on(7)).toEqual({ theirs: false, state: "open", reviewed: true, commented: false, isPrivate: true, closes: true });
  // A comment says the same, and it isn't a review.
  for (const number of [8, 10]) expect(await on(number)).toMatchObject({ theirs: false, reviewed: false, commented: true });
});

it("says it can't check, and never that it failed", async () => {
  // An issue's number, one without who opened it, one we never heard of, another repo, and a fellow without a GitHub account here.
  for (const check of [on(4), on(5), on(9), on(1, { repo: "someone/else" }), on(1, { who: bo })]) expect(await check).toBe("unknown");
});

it("only looks at links to a pull request", async () => {
  expect(pullIn("https://github.com/owls/map/pull/12/files")).toEqual({ repo: "owls/map", number: 12 });
  for (const link of ["", "https://github.com/owls/map/issues/12", "https://github.com.example.com/owls/map/pull/12", "https://example.com/pull/12", "https://github.com/owls/map/pull/12a"]) expect(pullIn(link), link).toBeNull();
  expect(await checkPulls(db, ana, [NO_CLAIMS])).toEqual([{}]);
});
