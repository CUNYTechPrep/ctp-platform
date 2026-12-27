// Which key is whose, against the local Postgres (DATABASE_URL). Every fixture
// has a per-run suffix and is removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Role } from "../../generated/prisma-node/enums";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { keysOf, linkKey, linkKeySchema, listKeyHolders, type KeyKind } from "./router-keys";
import { inSemester, twoSemesters, teaches } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the router key tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const people: Record<"staff" | "ana" | "ben" | "both" | "alum" | "mentor" | "partner" | "ta" | "oldTa", string> = { staff: "", ana: "", ben: "", both: "", alum: "", mentor: "", partner: "", ta: "", oldTa: "" };
const [KEY, OTHER] = [`${RUN}-1`, `${RUN}-2`];
const link = (routerId: string, userId: string | null, kind: KeyKind = "CODE") => linkKey(db, { actorId: people.staff, routerId, kind, userId });
const rowOf = (routerId: string) => db.routerKey.findUnique({ where: { routerId } });

beforeAll(async () => {
  for (const [name, role] of [["staff", "STAFF"], ["ana", "FELLOW"], ["ben", "FELLOW"], ["both", "STAFF"], ["alum", "ALUMNI"], ["mentor", "MENTOR"], ["partner", "EPL_PARTNER"], ["ta", "ALUMNI"], ["oldTa", "ALUMNI"]] as [keyof typeof people, Role][]) {
    people[name] = (await db.user.create({ data: { name: `Key ${name} ${RUN}`, email: `key-${name}-${RUN}@ctp-test.example`, role, extraRoles: name === "both" ? ["FELLOW"] : [], ...(name === "ta" || name === "oldTa" ? teaches("TA") : {}) } })).id;
  }
  const section = (name: "ta" | "oldTa", endsOn: Date) =>
    db.cohort.create({ data: { name: `${name} ${RUN}`, ...twoSemesters(`${name.toLowerCase()}-${RUN}`), endsOn, sections: { create: { semesterId: inSemester(`${name.toLowerCase()}-${RUN}`).semesterId, name: "Friday", slug: "friday", members: { create: { githubLogin: `${name.toLowerCase()}-${RUN}`, role: "TA", userId: people[name] } } } } } });
  await section("ta", new Date("2097-06-01"));
  await section("oldTa", new Date("2020-06-01"));
});
afterAll(async () => {
  await db.cohort.deleteMany({ where: { slug: { endsWith: RUN } } });
  await db.auditLog.deleteMany({ where: { actorId: people.staff } });
  await db.user.deleteMany({ where: { id: { in: Object.values(people) } } });
  await prisma.$disconnect();
});

describe("router keys", () => {
  it("have a UUID of our own that stays when they move, and the audit log has each change", async () => {
    expect(await link(KEY, people.ana)).toEqual({ ok: true });
    expect(await link(KEY, people.ana)).toEqual({ ok: true });
    const first = await rowOf(KEY);
    expect(first).toMatchObject({ id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f-]{27}$/), userId: people.ana, kind: "CODE" });
    expect(await link(KEY, people.ben)).toEqual({ ok: true });
    expect(await rowOf(KEY)).toMatchObject({ id: first!.id, userId: people.ben });
    expect(await link(KEY, null)).toEqual({ ok: true });
    expect(await rowOf(KEY)).toBeNull();
    const log = await db.auditLog.findMany({ where: { actorId: people.staff }, select: { action: true, targetId: true, metadata: true } });
    const count = (action: string, targetId: string) => log.filter((row) => row.action === action && row.targetId === targetId).length;
    expect([count("router_key.given", people.ana), count("router_key.taken_off", people.ana), count("router_key.given", people.ben), count("router_key.taken_off", people.ben)]).toEqual([1, 1, 1, 1]);
    expect(log.every(({ metadata }) => JSON.stringify(metadata) === JSON.stringify({ keyId: first!.id, routerId: KEY }))).toBe(true);
  });

  it("can be more than one for a person, of both kinds", async () => {
    for (const [routerId, kind] of [[KEY, "CODE"], [OTHER, "CODE"], [`${RUN}-3`, "MODELS"]] as const) expect(await link(routerId, people.ana, kind)).toEqual({ ok: true });
    expect(await keysOf(db, people.ana)).toEqual([{ routerId: KEY, kind: "CODE", name: null }, { routerId: OTHER, kind: "CODE", name: null }, { routerId: `${RUN}-3`, kind: "MODELS", name: null }]);
    expect(await keysOf(db, people.ben)).toEqual([]);
    const holders = (await listKeyHolders(db)).filter(({ name }) => name.endsWith(RUN));
    expect(holders.map(({ id, keys, as }) => [id, keys.length, as])).toEqual([[people.ana, 3, "Fellow"], [people.ben, 0, "Fellow"], [people.both, 0, "Staff"], [people.staff, 0, "Staff"], [people.ta, 0, "TA"]]);
  });

  it.each(["both", "staff", "ta"] as const)("are for %s too", async (name) => {
    expect(await link(`${RUN}-4-${name}`, people[name])).toEqual({ ok: true });
    expect(await keysOf(db, people[name])).toEqual([{ routerId: `${RUN}-4-${name}`, kind: "CODE", name: null }]);
  });

  it("aren't for alumni, mentors or partners, and whoever had one still shows up with theirs", async () => {
    for (const name of ["alum", "mentor", "partner", "oldTa"] as const) expect(await link(`${RUN}-5`, people[name])).toMatchObject({ ok: false, status: 409 });
    await db.user.update({ where: { id: people.ben }, data: { status: "SUSPENDED" } });
    expect(await link(`${RUN}-5`, people.ben)).toMatchObject({ ok: false, status: 409 });
    expect(await link(`${RUN}-5`, "nobody")).toMatchObject({ ok: false, status: 404 });
    expect(await rowOf(`${RUN}-5`)).toBeNull();
    await db.user.update({ where: { id: people.ana }, data: { role: "ALUMNI" } });
    expect((await listKeyHolders(db)).find(({ id }) => id === people.ana)).toMatchObject({ as: null, keys: expect.arrayContaining([KEY]) });
  });

  it("are saved by the router's id, so a key itself is refused", () => {
    const parse = (routerId: string, more: object = {}) => linkKeySchema.safeParse({ routerId, kind: "CODE", userId: null, ...more }).success;
    expect([parse("1a2b3c4d"), parse(`sk-${"x".repeat(64)}`), parse("sk-short"), parse("1a2b3c4d", { kind: "ADMIN" })]).toEqual([true, false, false, false]);
  });
});
