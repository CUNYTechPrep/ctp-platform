// Which key is whose, against the local Postgres (DATABASE_URL). Every fixture
// has a per-run suffix and is removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Role } from "../../generated/prisma-node/enums";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { codeKeySchema, keyOf, listCodeKeyHolders, setCodeKey } from "./code-keys";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the code key tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const people: Record<"staff" | "ana" | "ben" | "both", string> = { staff: "", ana: "", ben: "", both: "" };
const [KEY, OTHER] = [`${RUN}-1`, `${RUN}-2`];
const set = (keyId: string, userId: string | null) => setCodeKey(db, { actorId: people.staff, keyId, userId });

beforeAll(async () => {
  for (const [name, role] of [["staff", "STAFF"], ["ana", "FELLOW"], ["ben", "FELLOW"], ["both", "STAFF"]] as [keyof typeof people, Role][]) {
    people[name] = (await db.user.create({ data: { name: `Key ${name} ${RUN}`, email: `key-${name}-${RUN}@ctp-test.example`, role, extraRoles: name === "both" ? ["FELLOW"] : [] } })).id;
  }
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: people.staff } });
  await db.user.deleteMany({ where: { id: { in: Object.values(people) } } });
  await prisma.$disconnect();
});

describe("code keys", () => {
  it("go to one fellow at a time, and the audit log has each change", async () => {
    expect(await set(KEY, people.ana)).toEqual({ ok: true });
    expect(await set(KEY, people.ana)).toEqual({ ok: true });
    expect(await set(OTHER, people.ana)).toMatchObject({ ok: false, status: 409 });
    expect(await set(KEY, people.ben)).toEqual({ ok: true });
    expect([await keyOf(db, people.ana), await keyOf(db, people.ben)]).toEqual([null, KEY]);
    expect((await listCodeKeyHolders(db)).filter(({ name }) => name.endsWith(RUN)).map(({ keyId }) => keyId)).toEqual([null, KEY, null]);
    expect(await set(KEY, null)).toEqual({ ok: true });
    expect(await keyOf(db, people.ben)).toBeNull();
    const log = await db.auditLog.findMany({ where: { actorId: people.staff }, select: { action: true, targetId: true } });
    const count = (action: string, targetId: string) => log.filter((row) => row.action === action && row.targetId === targetId).length;
    expect([count("code_key.given", people.ana), count("code_key.taken_off", people.ana), count("code_key.given", people.ben), count("code_key.taken_off", people.ben)]).toEqual([1, 1, 1, 1]);
  });

  it("are for someone who is staff and a fellow too", async () => {
    expect((await listCodeKeyHolders(db)).map(({ id }) => id)).toContain(people.both);
    expect(await set(KEY, people.both)).toEqual({ ok: true });
    expect(await keyOf(db, people.both)).toBe(KEY);
    expect(await set(KEY, null)).toEqual({ ok: true });
  });

  it("are only for fellows", async () => {
    expect(await set(KEY, people.staff)).toMatchObject({ ok: false, status: 409 });
    expect(await set(KEY, "nobody")).toMatchObject({ ok: false, status: 404 });
  });

  it("are saved by the router's id, so a key itself is refused", () => {
    expect(codeKeySchema.safeParse({ keyId: "1a2b3c4d", userId: null }).success).toBe(true);
    expect(codeKeySchema.safeParse({ keyId: `sk-${"x".repeat(64)}`, userId: null }).success).toBe(false);
    expect(codeKeySchema.safeParse({ keyId: "sk-short", userId: null }).success).toBe(false);
  });
});
