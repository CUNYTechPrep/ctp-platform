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
  const review = (pull: number, reviewerId: string) => ({ id: `${RUN}-${pull}`, pull, reviewerId, submittedAt: at });
  await db.gitHubRepo.create({ data: { id: RUN, installationId: RUN, fullName: REPO, issues: { create: [pull(1, { closedAt: at, mergeSha: "a" }), pull(2, { authorId: "8", closes: false }), pull(3, { closedAt: at, closes: null }), { ...pull(4), pull: false }, pull(5, { authorId: null }), pull(6, { authorId: "8", closedAt: at, mergeSha: "b" }), pull(7, { authorId: null })] }, reviews: { create: [review(2, "9"), review(6, `7${RUN}`), review(7, `7${RUN}`)] } } });
});
afterAll(async () => {
  await db.gitHubRepo.deleteMany({ where: { id: RUN } });
  await db.user.deleteMany({ where: { id: { in: [ana, bo] } } });
  await db.$disconnect();
});

const on = async (number: number, { who = ana, repo = REPO } = {}) => (await checkPulls(db, who, [{ ...NO_CLAIMS, execution: { text: "Search", link: `https://github.com/${repo}/pull/${number}` } }]))[0]!.execution;

it("knows whose it is, whether it's merged and whether it closes an issue", async () => {
  expect(await on(1, { repo: REPO.toUpperCase() })).toEqual({ theirs: true, reviewed: false, state: "merged", closes: true });
  expect(await on(2)).toEqual({ theirs: false, reviewed: false, state: "open", closes: false });
  expect(await on(3)).toEqual({ theirs: true, reviewed: false, state: "closed", closes: null });
});

it("knows that they reviewed someone else's", async () => {
  expect(await on(6)).toEqual({ theirs: false, reviewed: true, state: "merged", closes: true });
  // Nobody can review their own, so it's someone else's even when we don't know whose.
  expect(await on(7)).toEqual({ theirs: false, reviewed: true, state: "open", closes: true });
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
