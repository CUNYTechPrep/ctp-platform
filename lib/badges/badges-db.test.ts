import { EVERY_STAFF_ACCESS } from "../permissions";
// Giving and taking badges against the local Postgres (DATABASE_URL). Every
// fixture has a per-run suffix and is removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import type { Role } from "../../generated/prisma-node/enums";
import type { BadgeChange } from "./badges";
import { changeBadge, listBadgeHolders, setBadgeShown } from "./service";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the badge tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const prisma = createNodeClient(DATABASE_URL);
const db = prisma;
const ids: string[] = [];
let staff = "";

async function person(label: string, role: Role = "FELLOW") {
  const { id } = await db.user.create({ data: { name: `Badge ${label} ${RUN}`, email: `badge-${label}-${RUN}@ctp-test.example`, role } });
  ids.push(id);
  return id;
}
const change = (userId: string, wanted: BadgeChange) => changeBadge(db, { actorId: staff, userId, change: wanted });
const held = async (userId: string) => (await db.badge.findMany({ where: { userId }, orderBy: { kind: "asc" }, select: { kind: true, level: true } })).map(({ kind, level }) => [kind, level]);
const logged = async (userId: string) => (await db.auditLog.findMany({ where: { targetId: userId }, orderBy: { createdAt: "asc" } })).map(({ actorId, action, metadata }) => ({ actorId, action, metadata }));

beforeAll(async () => {
  staff = await person("staff", "STAFF");
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { targetId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("changing badges", () => {
  it("keeps one level, and the audit log has each change with who made it", async () => {
    const fellow = await person("levels");
    expect(await change(fellow, { kind: "LEVEL", from: 1, to: 2 })).toEqual({ ok: true });
    expect(await change(fellow, { kind: "LEVEL", from: 2, to: 3 })).toEqual({ ok: true });
    expect(await held(fellow)).toEqual([["LEVEL", 3]]);
    expect(await change(fellow, { kind: "LEVEL", from: 3, to: 1 })).toEqual({ ok: true });
    expect(await held(fellow)).toEqual([]);
    expect(await logged(fellow)).toEqual([
      { actorId: staff, action: "badge.given", metadata: { badge: "LEVEL", from: "FE1", to: "FE2" } },
      { actorId: staff, action: "badge.given", metadata: { badge: "LEVEL", from: "FE2", to: "FE3" } },
      { actorId: staff, action: "badge.taken_away", metadata: { badge: "LEVEL", from: "FE3", to: "FE1" } },
    ]);
  });

  it("adds role badges up, and takes one away without the others", async () => {
    const fellow = await person("roles");
    await change(fellow, { kind: "TPM", give: true });
    await change(fellow, { kind: "SECURITY", give: true });
    expect(await held(fellow)).toEqual([["TPM", null], ["SECURITY", null]]);
    await change(fellow, { kind: "TPM", give: false });
    expect(await held(fellow)).toEqual([["SECURITY", null]]);
  });

  it("changes and logs nothing when the page was out of date", async () => {
    const fellow = await person("stale");
    await change(fellow, { kind: "LEVEL", from: 1, to: 2 });
    expect(await change(fellow, { kind: "LEVEL", from: 1, to: 2 })).toMatchObject({ ok: false, status: 409 });
    expect(await change(fellow, { kind: "DEVOPS", give: false })).toMatchObject({ ok: false, status: 409 });
    expect(await held(fellow)).toEqual([["LEVEL", 2]]);
    expect(await logged(fellow)).toHaveLength(1);
  });

  it("goes up one level at a time, and down as far as it takes", async () => {
    const fellow = await person("skips");
    for (const to of [3, 4] as const) expect(await change(fellow, { kind: "LEVEL", from: 1, to })).toEqual({ ok: false, status: 409, message: "Levels go up one at a time." });
    expect(await held(fellow)).toEqual([]);
    for (const from of [1, 2] as const) expect(await change(fellow, { kind: "LEVEL", from, to: (from + 1) as 2 | 3 })).toEqual({ ok: true });
    expect(await change(fellow, { kind: "LEVEL", from: 3, to: 1 })).toEqual({ ok: true });
  });

  it("lets one of two people win when both press at once", async () => {
    const fellow = await person("race");
    const results = await Promise.all([1, 2].map(() => change(fellow, { kind: "LEVEL", from: 1, to: 2 })));
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await logged(fellow)).toHaveLength(1);
  });

  it("gives none to someone who isn't a fellow, and still takes them away", async () => {
    const former = await person("former");
    for (const from of [1, 2] as const) await change(former, { kind: "LEVEL", from, to: (from + 1) as 2 | 3 });
    await db.user.update({ where: { id: former }, data: { role: "ALUMNI" } });
    expect(await change(former, { kind: "LEVEL", from: 3, to: 4 })).toMatchObject({ ok: false, status: 409 });
    expect(await change(former, { kind: "TPM", give: true })).toMatchObject({ ok: false, status: 409 });
    expect(await change(former, { kind: "LEVEL", from: 3, to: 2 })).toEqual({ ok: true });
    expect(await change("nobody", { kind: "TPM", give: true })).toMatchObject({ ok: false, status: 404 });
  });

  it("can't store a level that isn't one", async () => {
    const fellow = await person("check");
    await expect(db.badge.create({ data: { userId: fellow, kind: "LEVEL", level: 1 } })).rejects.toThrow();
    await expect(db.badge.create({ data: { userId: fellow, kind: "LEVEL" } })).rejects.toThrow();
    await expect(db.badge.create({ data: { userId: fellow, kind: "TPM", level: 2 } })).rejects.toThrow();
  });
});

describe("showing a badge", () => {
  const shown = async (userId: string) => (await db.badge.findMany({ where: { userId }, orderBy: { kind: "asc" }, select: { shown: true } })).map((badge) => badge.shown);

  it("is off for a new badge, and each has its own switch", async () => {
    const fellow = await person("shown");
    await change(fellow, { kind: "LEVEL", from: 1, to: 2 });
    await change(fellow, { kind: "DEVOPS", give: true });
    expect(await shown(fellow)).toEqual([false, false]);
    expect(await setBadgeShown(db, { userId: fellow, badge: "FE2", shown: true })).toBe(true);
    expect(await shown(fellow)).toEqual([true, false]);
    expect(await setBadgeShown(db, { userId: fellow, badge: "DEVOPS", shown: true })).toBe(true);
    expect(await setBadgeShown(db, { userId: fellow, badge: "FE2", shown: false })).toBe(true);
    expect(await shown(fellow)).toEqual([false, true]);
  });

  it("stays as it was when the level changes, and an old page can't change the new one", async () => {
    const fellow = await person("promoted");
    await change(fellow, { kind: "LEVEL", from: 1, to: 2 });
    await setBadgeShown(db, { userId: fellow, badge: "FE2", shown: true });
    await change(fellow, { kind: "LEVEL", from: 2, to: 3 });
    expect(await shown(fellow)).toEqual([true]);
    expect(await setBadgeShown(db, { userId: fellow, badge: "FE2", shown: false })).toBe(false);
    expect(await shown(fellow)).toEqual([true]);
    await change(fellow, { kind: "LEVEL", from: 3, to: 1 });
    expect(await db.badge.findMany({ where: { userId: fellow }, omit: { level: false } })).toMatchObject([{ level: 1, shown: true }]);

    const hidden = await person("promoted-hidden");
    await change(hidden, { kind: "LEVEL", from: 1, to: 2 });
    await change(hidden, { kind: "LEVEL", from: 2, to: 3 });
    expect(await shown(hidden)).toEqual([false]);
  });

  it("changes only their own, and only a badge they have", async () => {
    const [owner, other] = [await person("owner"), await person("other")];
    await change(owner, { kind: "TPM", give: true });
    for (const badge of ["TPM", "FE2", "LEVEL", "nothing"]) expect(await setBadgeShown(db, { userId: other, badge, shown: true })).toBe(false);
    expect(await shown(owner)).toEqual([false]);
  });
});

describe("showing FE1", () => {
  it("makes a row while it's shown, and a new level takes its place, still shown", async () => {
    const fellow = await person("first");
    expect(await setBadgeShown(db, { userId: fellow, badge: "FE1", shown: true })).toBe(true);
    expect(await held(fellow)).toEqual([["LEVEL", 1]]);
    expect(await setBadgeShown(db, { userId: fellow, badge: "FE1", shown: false })).toBe(true);
    expect(await held(fellow)).toEqual([]);
    await setBadgeShown(db, { userId: fellow, badge: "FE1", shown: true });
    expect(await change(fellow, { kind: "LEVEL", from: 1, to: 2 })).toEqual({ ok: true });
    expect(await db.badge.findMany({ where: { userId: fellow }, omit: { level: false } })).toMatchObject([{ level: 2, shown: true }]);
    // From a page that was open before.
    expect(await setBadgeShown(db, { userId: fellow, badge: "FE1", shown: true })).toBe(false);
    expect(await held(fellow)).toEqual([["LEVEL", 2]]);
  });

  it("is only for people who are or were fellows", async () => {
    for (const role of ["MENTOR", "STAFF", "ALUMNI"] as const) expect(await setBadgeShown(db, { userId: await person(`never-${role}`, role), badge: "FE1", shown: true })).toBe(false);
  });

  it("doesn't put a former fellow on the staff's list by itself", async () => {
    const former = await person("only-first");
    await setBadgeShown(db, { userId: former, badge: "FE1", shown: true });
    await db.user.update({ where: { id: former }, data: { role: "ALUMNI" } });
    expect((await listBadgeHolders(db, { manager: { roles: ["STAFF"], ...EVERY_STAFF_ACCESS, teaches: [] }, filters: { q: `only-first ${RUN}` } })).total).toBe(0);
    // They can still take it off their profile, and can't put it back.
    expect(await setBadgeShown(db, { userId: former, badge: "FE1", shown: false })).toBe(true);
    expect(await setBadgeShown(db, { userId: former, badge: "FE1", shown: true })).toBe(false);
  });
});

describe("the list", () => {
  it("has fellows and whoever still has a badge, and finds them by name", async () => {
    const plain = await person("list-fellow");
    const mentor = await person("list-mentor", "MENTOR");
    const former = await person("list-former");
    await change(former, { kind: "PLATFORM", give: true });
    await db.user.update({ where: { id: former }, data: { role: "ALUMNI" } });
    const { rows, total } = await listBadgeHolders(db, { manager: { roles: ["STAFF"], ...EVERY_STAFF_ACCESS, teaches: [] }, filters: { q: `list-` } });
    const found = rows.filter(({ name }) => name.endsWith(RUN));
    expect(found.map(({ id }) => id).sort()).toEqual([plain, former].sort());
    expect(found.map(({ id }) => id)).not.toContain(mentor);
    expect(found.find(({ id }) => id === former)?.badges).toEqual({ level: 1, roles: ["PLATFORM"] });
    expect(total).toBeGreaterThanOrEqual(2);
  });
});
