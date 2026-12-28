// Changing a flag, and what /platform/flags reads. Against the local Postgres, with flags of its own that go away in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { addFlag, changeFlag } from "./flag-changes";
import { loadFlags } from "./flag-overview";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8).replace(/^./, "f");
const KEY = `test_${RUN}`;
let actor = "";
const by = (all = false) => ({ actorId: actor, all });

beforeAll(async () => {
  actor = (await db.user.create({ data: { name: "Flag Tester", role: "STAFF", email: `flags-${RUN}@ctp-test.example`, emailVerified: true } })).id;
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { targetType: "feature_flag", targetId: KEY } });
  await db.featureFlag.deleteMany({ where: { key: KEY } });
  await db.user.deleteMany({ where: { id: actor } });
  await db.$disconnect();
});

const flag = async () => (await loadFlags(db, {}, 7, new Date())).flags.find(({ key }) => key === KEY)!;

it("starts off, and reaches nobody", async () => {
  expect(await addFlag(db, by(), { key: KEY, description: "A test" })).toEqual({ ok: true });
  expect(await addFlag(db, by(), { key: KEY, description: "Again" })).toMatchObject({ ok: false, status: 409 });
  expect(await flag()).toMatchObject({ description: "A test", rollout: { enabled: false }, reaches: 0, moves: [] });
});

it("goes out to whom someone picked, and says when that changed and not who did it", async () => {
  const seen = (await flag()).updatedAt.toISOString();
  expect(await changeFlag(db, by(), { key: KEY, percent: 100, roles: ["STAFF"], seen })).toEqual({ ok: true });
  const now = await flag();
  const staff = await db.user.count({ where: { status: "ACTIVE", OR: [{ role: "STAFF" }, { extraRoles: { has: "STAFF" } }] } });
  expect(now.rollout).toEqual({ enabled: true, percent: 100, roles: ["STAFF"] });
  // Other tests make staff at the same time.
  expect(now.reaches).toBeGreaterThan(0);
  expect(Math.abs(now.reaches - staff)).toBeLessThan(40);
  expect(now.moves).toEqual([{ at: expect.any(Date), from: { enabled: false, percent: 0, roles: [] }, to: { enabled: true, percent: 100, roles: ["STAFF"] } }]);
  expect(JSON.stringify(now)).not.toContain(actor);
});

it("doesn't undo a change that the page didn't show yet", async () => {
  expect(await changeFlag(db, by(), { key: KEY, percent: 5, roles: [], seen: "2026-01-01T00:00:00.000Z" })).toMatchObject({ ok: false, status: 409 });
  expect((await flag()).rollout.percent).toBe(100);
});

it("turns off whatever the page showed, and writes that down once", async () => {
  expect(await changeFlag(db, by(), { key: KEY, off: true })).toEqual({ ok: true });
  expect(await changeFlag(db, by(), { key: KEY, off: true })).toEqual({ ok: true });
  expect(await flag()).toMatchObject({ rollout: { enabled: false, percent: 100 }, reaches: 0 });
  const log = await db.auditLog.findMany({ where: { targetType: "feature_flag", targetId: KEY }, orderBy: { createdAt: "asc" }, select: { action: true, actorId: true } });
  expect(log).toEqual(["flag.added", "flag.rolled_out", "flag.turned_off"].map((action) => ({ action, actorId: actor })));
  expect(await changeFlag(db, by(), { key: "test_not_there", off: true })).toMatchObject({ ok: false, status: 404 });
});

it("leaves a locked one to staff with the permission", async () => {
  const seen = (await flag()).updatedAt.toISOString();
  const rollout = { key: KEY, percent: 10, roles: [], seen };
  for (const change of [rollout, { key: KEY, off: true as const }]) expect(await changeFlag(db, by(), change, [KEY])).toMatchObject({ ok: false, status: 403 });
  expect(await addFlag(db, by(), { key: "test_locked", description: "Mine" }, ["test_locked"])).toMatchObject({ ok: false, status: 403 });
  expect(await db.featureFlag.count({ where: { key: "test_locked" } })).toBe(0);
  expect((await flag()).rollout.enabled).toBe(false);
  expect(await changeFlag(db, by(true), rollout, [KEY])).toEqual({ ok: true });
  expect((await flag()).rollout).toEqual({ enabled: true, percent: 10, roles: [] });
});
