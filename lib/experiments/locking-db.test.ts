// What a flag was set to before it was locked. Against the local Postgres, with a flag of its own that goes away in afterAll.

import "dotenv/config";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import { addFlag, changeFlag } from "./flag-changes";
import { loadFlags } from "./flag-overview";
import { isFlagEnabled } from "./flags";
import { LOCKED_FLAGS } from "./locked-flags";

const { KEY, NEW } = vi.hoisted(() => {
  const run = Math.random().toString(36).slice(2, 10);
  return { KEY: `test_lock_${run}`, NEW: `test_lock_new_${run}` };
});
vi.mock("./locked-flags", () => ({ LOCKED_FLAGS: [KEY, NEW] }));

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
let actorId = "";
const NOT_YET: readonly string[] = [];

beforeAll(async () => {
  actorId = (await db.user.create({ data: { name: "Lock Tester", role: "STAFF", email: `${KEY}@ctp-test.example`, emailVerified: true } })).id;
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { targetType: "feature_flag", targetId: { in: [KEY, NEW] } } });
  await db.featureFlag.deleteMany({ where: { key: { in: [KEY, NEW] } } });
  await db.user.deleteMany({ where: { id: actorId } });
  await db.$disconnect();
});

const isOn = () => isFlagEnabled(db, KEY, { personId: actorId, roles: ["STAFF"] });
const shown = async () => (await loadFlags(db, {}, 7, new Date())).flags.find(({ key }) => key === KEY)!;
const rollOut = async (all: boolean, list: readonly string[]) => changeFlag(db, { actorId, all }, { key: KEY, percent: 100, roles: [], seen: (await shown()).updatedAt.toISOString() }, list);

it.each([["a fellow", false], ["staff", true]])("is off once it's locked, when %s turned it on before", async (_, all) => {
  await db.featureFlag.deleteMany({ where: { key: KEY } });
  expect(await addFlag(db, { actorId, all }, { key: KEY, description: "A test" }, NOT_YET)).toEqual({ ok: true });
  expect(await rollOut(all, NOT_YET)).toEqual({ ok: true });
  expect(LOCKED_FLAGS).toContain(KEY);
  expect(await isOn()).toBe(false);
  expect(await shown()).toMatchObject({ locked: true, waits: true, reaches: 0, rollout: { enabled: false, percent: 100 } });
});

it("is on after staff turn it on again, also with the same setting, and the page says when", async () => {
  expect(await rollOut(false, LOCKED_FLAGS)).toMatchObject({ ok: false, status: 403 });
  expect(await isOn()).toBe(false);
  expect(await rollOut(true, LOCKED_FLAGS)).toEqual({ ok: true });
  expect(await isOn()).toBe(true);
  expect(await shown()).toMatchObject({ waits: false, rollout: { enabled: true, percent: 100 } });
  expect((await shown()).moves[0]).toMatchObject({ from: { enabled: false }, to: { enabled: true } });
});

it("forgets that when someone changes it while it isn't locked", async () => {
  expect(await rollOut(false, NOT_YET)).toEqual({ ok: true });
  expect(await isOn()).toBe(false);
});

it("starts off when staff add it, and then goes by what they set", async () => {
  expect(await addFlag(db, { actorId, all: true }, { key: NEW, description: "A test" })).toEqual({ ok: true });
  expect(await db.featureFlag.findUnique({ where: { key: NEW }, select: { enabled: true, setWhileLocked: true } })).toEqual({ enabled: false, setWhileLocked: true });
});
