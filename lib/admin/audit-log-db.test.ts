// What staff read of the audit log, against the local Postgres. Fixtures carry a
// per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { AUDIT_PAGE_SIZE, loadAuditLog, toAuditFilters } from "./audit-log";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the audit log tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const KEY = `key-${RUN}`;
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const ids: Record<string, string> = {};
// Far ahead, so these are on days of their own.
const at = (time: string) => new Date(`2098-${time}`);

const read = (params: Record<string, string>) => loadAuditLog(db, toAuditFilters(params));
const idsOf = async (params: Record<string, string>) => (await read(params)).entries.map(({ id }) => id.replace(`${RUN}-`, ""));
const add = (id: string, action: string, createdAt: Date, more: object = {}) =>
  db.auditLog.create({ data: { id: `${RUN}-${id}`, actorId: ids.staff!, action, targetType: "user", targetId: ids.ana!, createdAt, ...more } });

beforeAll(async () => {
  for (const name of ["staff", "ana", "ben"]) ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${name}-${RUN}@ctp-test.example`, emailVerified: true, githubLogin: `${name}-${RUN}` } })).id;
  await db.routerKey.create({ data: { routerId: KEY, kind: "CODE", userId: ids.ana! } });
  const invitation = await db.invitation.create({ data: { email: `new-${RUN}@ctp-test.example`, role: "FELLOW", invitedById: ids.staff!, expiresAt: at("12-31T00:00:00Z") } });
  // 11:30 PM on June 1 in New York, and half an hour later it's June 2 there.
  await add("late", "badge.given", at("06-02T03:30:00Z"), { metadata: { badge: "TPM" } });
  await add("next", "user.roles_changed", at("06-02T04:00:00Z"), { metadata: { from: ["FELLOW"], to: ["ALUMNI"] } });
  await add("invited", "invitation.created", at("06-03T12:00:00Z"), { targetType: "invitation", targetId: invitation.id });
  const key = { targetType: "router_key", targetId: KEY };
  await add("asked", "router_key.change_asked", at("06-04T12:00:00Z"), { ...key, metadata: { routerId: KEY, state: "paused" } });
  await add("came", "router_key.paused", at("06-04T12:00:01Z"), { ...key, metadata: { routerId: KEY, state: "paused", asked: `${RUN}-asked` } });
  await add("lost", "router_key.change_asked", at("06-04T12:00:02Z"), { ...key, metadata: { routerId: KEY, state: "off" } });
  await add("ben", "agent.run_stopped", at("06-05T12:00:00Z"), { actorId: null, targetId: ids.ben!, metadata: { prompt: "private" } });
  await add("gone", "user.roles_changed", at("06-05T12:00:01Z"), { actorId: null, targetId: `gone-${RUN}` });
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { id: { startsWith: RUN } } });
  await db.invitation.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await db.user.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await prisma.$disconnect();
});

const ALL = { from: "2098-06-01", to: "2098-06-30" };

describe("the audit log", () => {
  it("finds what someone did and what was done to them, their invitations and their keys", async () => {
    expect(await idsOf({ ...ALL, person: `staff ${RUN}` })).toEqual(["lost", "came", "asked", "invited", "next", "late"]);
    expect(await idsOf({ ...ALL, person: `ANA-${RUN}` })).toEqual(["lost", "came", "asked", "next", "late"]);
    expect(await idsOf({ ...ALL, person: `new-${RUN}@` })).toEqual(["invited"]);
    expect(await read({ person: ids.ben! })).toMatchObject({ one: `ben ${RUN}`, entries: [{ id: `${RUN}-ben` }] });
    // An account that's gone is still there under its id.
    expect(await idsOf({ person: `gone-${RUN}` })).toEqual(["gone"]);
    expect(await idsOf({ person: `nobody-${RUN}` })).toEqual([]);
  });

  it("goes by the kind and by the day in New York", async () => {
    expect(await idsOf({ from: "2098-06-01", to: "2098-06-01" })).toEqual(["late"]);
    expect(await idsOf({ from: "2098-06-02", to: "2098-06-02" })).toEqual(["next"]);
    expect(await idsOf({ ...ALL, kind: "keys" })).toEqual(["lost", "came", "asked"]);
    expect(await idsOf({ ...ALL, kind: "other" })).toEqual(["ben"]);
    expect(toAuditFilters({ kind: "toString", from: "2098-02-31", to: "x", before: "x", person: ["  ana ", "b"] })).toEqual({ person: "ana", kind: null, from: "", to: "", before: "" });
  });

  it("says what came of what was asked, also when the answer isn't in the list", async () => {
    const outcomes = Object.fromEntries((await read({ ...ALL, kind: "keys" })).entries.map(({ id, outcome }) => [id.replace(`${RUN}-`, ""), outcome]));
    expect(outcomes).toEqual({ lost: "unknown", came: null, asked: "happened" });
  });

  it("shows no value of an action it doesn't know", async () => {
    expect(JSON.stringify(await read({ person: ids.ben! }))).not.toContain("private");
  });

  it("goes through every entry once, also when many have the same time", async () => {
    const createdAt = at("07-01T12:00:00Z");
    const many = Array.from({ length: AUDIT_PAGE_SIZE * 2 + 3 }, (_, index) => ({ id: `${RUN}-many-${index}`, action: "badge.given", targetType: "user", targetId: ids.ana!, createdAt }));
    await db.auditLog.createMany({ data: many });
    const seen: string[] = [];
    const sizes: number[] = [];
    let before: string | null = "";
    while (before !== null) {
      const page = await read({ from: "2098-07-01", to: "2098-07-01", before });
      seen.push(...page.entries.map(({ id }) => id));
      sizes.push(page.entries.length);
      before = page.older;
    }
    expect(sizes).toEqual([AUDIT_PAGE_SIZE, AUDIT_PAGE_SIZE, 3]);
    expect([...seen].sort()).toEqual(many.map(({ id }) => id).sort());
  });

  it("asks for more of the name when too many people match", async () => {
    await db.user.createMany({ data: Array.from({ length: 51 }, (_, index) => ({ name: `Crowd ${RUN}`, email: `crowd${index}-${RUN}@ctp-test.example` })) });
    expect(await read({ person: `Crowd ${RUN}` })).toMatchObject({ tooMany: true, entries: [] });
  });
});
