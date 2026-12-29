// Changing a flag, and what /platform/flags reads. Against the local Postgres, with flags of its own that go away in afterAll.

import "dotenv/config";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import { changeFlag, startTest, stopTest } from "./flag-changes";
import type { FlagKey } from "./flag-list";
import { loadFlags } from "./flag-overview";
import { experimentOf } from "./flag-tests";
import { flagVersion, isFlagEnabled } from "./flags";
import { LOCKED_FLAGS } from "./locked-flags";
import { loadExperiments } from "./results";

const { RUN, KEY, PRACTICE } = vi.hoisted(() => {
  const RUN = `f${Math.random().toString(36).slice(2, 9)}`;
  return { RUN, KEY: `test_${RUN}` as FlagKey, PRACTICE: `practice_${RUN}` as FlagKey };
});
vi.mock("./flag-list", async (original) => ({ ...(await original<typeof import("./flag-list")>()), FLAGS: { [KEY]: "A test", [PRACTICE]: "Made up" }, isListed: (key: string) => [KEY, PRACTICE].includes(key as FlagKey) }));

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const GONE = `test_${RUN}_gone`;
const BUSY = `test_${RUN}_busy`;
let actor = "";
const people = Array.from({ length: 40 }, (_, at) => ({ personId: `unit-${RUN}-${at}`, roles: ["FELLOW" as const] }));
const by = (all = false) => ({ actorId: actor, all });

beforeAll(async () => {
  await db.user.createMany({ data: people.map(({ personId }) => ({ id: personId, name: "Flag Person", role: "FELLOW" as const, email: `${personId}@ctp-test.example`, emailVerified: true })) });
  actor = (await db.user.create({ data: { name: "Flag Tester", role: "STAFF", email: `flags-${RUN}@ctp-test.example`, emailVerified: true } })).id;
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { targetType: "feature_flag", targetId: { in: [KEY, BUSY, GONE] } } });
  await db.experimentAssignment.deleteMany({ where: { unitId: { startsWith: `unit-${RUN}` } } });
  await db.event.deleteMany({ where: { actorId: { startsWith: `unit-${RUN}` } } });
  await db.featureFlag.deleteMany({ where: { key: { in: [KEY, GONE] } } });
  await db.user.deleteMany({ where: { id: { in: [actor, ...people.map(({ personId }) => personId)] } } });
  await db.$disconnect();
});

const flag = async () => (await loadFlags(db, {}, 7, new Date())).flags.find(({ key }) => key === KEY)!;

it("starts off, and reaches nobody", async () => {
  expect(await flag()).toMatchObject({ description: "A test", updatedAt: null, rollout: { enabled: false }, reaches: 0, moves: [] });
  expect(await isFlagEnabled(db, KEY, people[0]!)).toBe(false);
  expect(await changeFlag(db, by(), { key: KEY, off: true })).toEqual({ ok: true });
  // Reading it, or turning off what's off, makes no row and no entry.
  expect(await db.featureFlag.count({ where: { key: KEY } })).toBe(0);
  expect(await db.auditLog.count({ where: { targetId: KEY } })).toBe(0);
});

it("shows a made-up one only where the seed made it", async () => {
  const locked = (key: string) => LOCKED_FLAGS.includes(key);
  expect((await loadFlags(db, {}, 7, new Date())).flags.map(({ key }) => key).filter((key) => !locked(key))).toEqual([KEY]);
});

it("takes the first change from one person, when two make it at once", async () => {
  const change = { key: KEY, percent: 30, roles: [], seen: null };
  const both = await Promise.all([changeFlag(db, by(), change), changeFlag(db, by(), change)]);
  expect(both.map(({ ok }) => ok).sort()).toEqual([false, true]);
  expect(await changeFlag(db, by(), change)).toMatchObject({ ok: false, status: 409 });
  expect(await startTest(db, by(), await start({ seen: null }))).toMatchObject({ ok: false, status: 409 });
  expect(await flag()).toMatchObject({ rollout: { enabled: true, percent: 30 }, moves: [{ from: { enabled: false, percent: 0 }, to: { percent: 30 } }] });
});

it("can start with a test", async () => {
  await db.auditLog.deleteMany({ where: { targetId: KEY } });
  await db.featureFlag.deleteMany({ where: { key: KEY } });
  expect(await startTest(db, by(), await start({ seen: null }))).toEqual({ ok: true });
  expect((await flag()).test).not.toBeNull();
  await db.auditLog.deleteMany({ where: { targetId: KEY } });
  await db.featureFlag.deleteMany({ where: { key: KEY } });
});

it("is off when it isn't in the list, whatever its row says, and only its test can still be stopped", async () => {
  await db.featureFlag.create({ data: { key: GONE, description: "Added on the page once", enabled: true, rolloutPercent: 100 } });
  const { id } = await db.flagTest.create({ data: { flagKey: GONE, versions: [{ key: "off", weight: 50 }, { key: "on", weight: 50 }], metric: "core.profile.updated", expects: "Something changes", endsAt: new Date(Date.now() + 86_400_000) } });
  expect(await flagVersion(db, GONE as FlagKey, people[0]!)).toBe("off");
  expect((await loadFlags(db, {}, 7, new Date())).flags.some(({ key }) => key === GONE)).toBe(false);
  for (const all of [false, true]) {
    for (const change of [{ key: GONE, off: true as const }, { key: GONE, percent: 100, roles: [], seen: null }]) expect(await changeFlag(db, by(all), change)).toMatchObject({ ok: false, status: 404 });
    expect(await startTest(db, by(all), { ...(await start({ seen: null })), key: GONE })).toMatchObject({ ok: false, status: 404 });
    expect(await changeFlag(db, by(all), { key: `test_${RUN}_never`, percent: 100, roles: [], seen: null })).toMatchObject({ ok: false, status: 404 });
  }
  expect(await db.featureFlag.count({ where: { key: `test_${RUN}_never` } })).toBe(0);
  expect(await stopTest(db, by(), { key: GONE, test: id, pick: "on" })).toEqual({ ok: true });
  expect(await flagVersion(db, GONE as FlagKey, people[0]!)).toBe("off");
});

it("goes out to whom someone picked, and says when that changed and not who did it", async () => {
  expect(await changeFlag(db, by(), { key: KEY, percent: 100, roles: ["STAFF"], seen: null })).toEqual({ ok: true });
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
  expect(log).toEqual(["flag.rolled_out", "flag.turned_off"].map((action) => ({ action, actorId: actor })));
  expect(await changeFlag(db, by(), { key: "test_not_there", off: true })).toMatchObject({ ok: false, status: 404 });
});

it("leaves a locked one to staff with the permission", async () => {
  const seen = (await flag()).updatedAt!.toISOString();
  const rollout = { key: KEY, percent: 10, roles: [], seen };
  for (const change of [rollout, { key: KEY, off: true as const }]) expect(await changeFlag(db, by(), change, [KEY])).toMatchObject({ ok: false, status: 403 });
  expect((await flag()).rollout.enabled).toBe(false);
  expect(await changeFlag(db, by(true), rollout, [KEY])).toEqual({ ok: true });
  expect((await flag()).rollout).toEqual({ enabled: true, percent: 10, roles: [] });
});

const start = async (more: object = {}) => ({ key: KEY, versions: [{ key: "off", weight: 50 }, { key: "short", weight: 50 }], metric: "core.profile.updated" as const, expects: "More saves, because it's shorter.", days: 28 as const, percent: 100, roles: ["FELLOW" as const], seen: (await flag()).updatedAt?.toISOString() ?? null, ...more });

it("splits the people a flag reaches, counts each of them once, and gives everyone the version that's picked", async () => {
  expect(await startTest(db, by(), await start(), [KEY])).toMatchObject({ ok: false, status: 403 });
  expect(await startTest(db, by(), await start({ seen: new Date(0).toISOString() }))).toMatchObject({ ok: false, status: 409 });
  expect(await startTest(db, by(), await start())).toEqual({ ok: true });
  expect(await startTest(db, by(), await start())).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("already") });
  // New people halfway would change what comes of it.
  expect(await changeFlag(db, by(), { key: KEY, percent: 50, roles: [], seen: (await flag()).updatedAt!.toISOString() })).toMatchObject({ ok: false, status: 409 });

  const got: string[] = [];
  for (const person of people) got.push(await flagVersion(db, KEY, person));
  expect(new Set(got)).toEqual(new Set(["off", "short"]));
  for (const [at, person] of people.slice(0, 5).entries()) expect(await isFlagEnabled(db, KEY, person)).toBe(got[at] !== "off");
  expect(await flagVersion(db, KEY, { personId: `unit-${RUN}-mentor`, roles: ["MENTOR"] })).toBe("off");
  expect(await flagVersion(db, KEY, {})).toBe("off");

  const { id } = (await flag()).test!;
  const met = await db.experimentAssignment.findMany({ where: { experimentKey: experimentOf(id) }, select: { firstExposedAt: true } });
  expect(met).toHaveLength(people.length);
  expect(met.every(({ firstExposedAt }) => firstExposedAt)).toBe(true);
  expect(await db.event.count({ where: { name: "experiments.exposure.logged", subjectId: experimentOf(id) } })).toBe(people.length);

  // As if they met it ten days ago, and everyone with the short one saved their profile the day after.
  const DAY = 24 * 60 * 60 * 1000;
  const then = new Date(Date.now() - 10 * DAY);
  await db.experimentAssignment.updateMany({ where: { experimentKey: experimentOf(id) }, data: { firstExposedAt: then } });
  await db.event.createMany({ data: people.filter((_, at) => got[at] === "short").map(({ personId }) => ({ name: "core.profile.updated", module: "core", actorId: personId, occurredAt: new Date(then.getTime() + DAY), properties: {} })) });
  const seen = (await loadExperiments(db, new Date())).find(({ key }) => key === experimentOf(id))!;
  const short = got.filter((version) => version === "short").length;
  expect(seen).toMatchObject({ flag: KEY, state: "running", test: { id }, versions: [{ key: "off", people: 40 - short, result: { did: 0 }, compared: null }, { key: "short", people: short, result: { people: short, did: short }, compared: { difference: 100, says: "more" } }] });

  expect(await stopTest(db, by(), { key: KEY, test: id, pick: "long" })).toMatchObject({ ok: false, status: 409 });
  expect(await stopTest(db, by(), { key: KEY, test: id, pick: "short" }, [KEY])).toMatchObject({ ok: false, status: 403 });
  expect(await stopTest(db, by(), { key: KEY, test: id, pick: "short" })).toEqual({ ok: true });
  expect(await stopTest(db, by(), { key: KEY, test: id, pick: "off" })).toMatchObject({ ok: false, status: 409 });
  expect(await flag()).toMatchObject({ version: "short", test: null });
  for (const person of people.slice(0, 5)) expect(await flagVersion(db, KEY, person)).toBe("short");
});

it("ends a test when the flag is turned off or off is picked", async () => {
  expect(await startTest(db, by(), await start())).toEqual({ ok: true });
  expect(await changeFlag(db, by(), { key: KEY, off: true })).toEqual({ ok: true });
  expect(await flag()).toMatchObject({ test: null, rollout: { enabled: false } });
  expect(await startTest(db, by(), await start())).toEqual({ ok: true });
  expect(await stopTest(db, by(), { key: KEY, test: (await flag()).test!.id, pick: "off" })).toEqual({ ok: true });
  const now = await flag();
  expect(now).toMatchObject({ test: null, version: null, rollout: { enabled: false } });
  expect(now.moves[0]!.to.enabled).toBe(false);
});

it("writes down what it was when it's turned off, also when that changes at the same moment", async () => {
  expect(await changeFlag(db, by(), { key: KEY, percent: 10, roles: [], seen: (await flag()).updatedAt!.toISOString() })).toEqual({ ok: true });
  let off: ReturnType<typeof changeFlag> | undefined;
  await db.$transaction(async (tx) => {
    await tx.featureFlag.update({ where: { key: KEY }, data: { rolloutPercent: 70 }, select: { id: true } });
    off = changeFlag(db, by(), { key: KEY, off: true });
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  expect(await off).toEqual({ ok: true });
  expect((await flag()).moves[0]).toMatchObject({ from: { enabled: true, percent: 70 }, to: { enabled: false } });
});

it("keeps what happened to a quiet flag when another one changes a lot", async () => {
  const before = (await flag()).moves.length;
  expect(before).toBeGreaterThan(0);
  const metadata = { from: { enabled: false, percent: 0, roles: [] } };
  await db.auditLog.createMany({ data: Array.from({ length: 201 }, () => ({ actorId: actor, action: "flag.turned_off", targetType: "feature_flag", targetId: BUSY, metadata })) });
  expect((await flag()).moves).toHaveLength(before);
});
