// The notes on audit entries, against the local Postgres (DATABASE_URL) and a made-up router: where each one is
// saved, who reads it, and that it goes nowhere else. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { CodeUse } from "../ai/code-use";
import { saveKeyLimits } from "../ai/router-limits";
import { setKeyState } from "../ai/stop-router-key";
import type { Db } from "../auth/store";
import { changeBadge } from "../badges/service";
import { dropFellow, undoDrop } from "../cohorts/drop";
import { setTrack } from "../cohorts/service";
import { createAdapter } from "../db";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";
import type { StaffRole } from "../permissions";
import type { Role } from "../roles";
import { loadAuditLog, toAuditFilters } from "./audit-log";
import { removeAccount } from "./remove-account";
import { changeRoles } from "./roles";
import { changeStaffAccess } from "./staff-service";
import { takeOffStaff } from "./take-off-staff";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const COHORT = `note-${RUN}`;
const now = new Date("2027-03-10T17:00:00Z");
const ids: Record<string, string> = {};
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const fetcher = vi.fn<typeof fetch>(async (address, init) => new Response(JSON.stringify({ id: String(address).split("/").at(-2), ...(JSON.parse(String(init?.body)) as object) })));
const keyOf = (name: string) => `${name}-${RUN}`;
const readUse = async (): Promise<CodeUse> => ({ state: "ok", keys: [], models: ["ana"].map((name) => ({ id: keyOf(name), name })) });

const make = async (name: string, role: Role, staffRoles: StaffRole[] = []) => {
  ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `note-${name}-${RUN}@ctp-test.example`, githubLogin: `note-${name}-${RUN}`, emailVerified: true, role, ...(role === "STAFF" ? { staffAccess: { create: { staffRoles } } } : {}) } })).id;
};
const written = async (targetId: string) => (await db.auditLog.findMany({ where: { targetId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { action: true, note: true } })).map(({ action, note }) => [action, note]);

beforeAll(async () => {
  await make("admin", "STAFF", ["ADMIN", "WEB_DEV"]);
  await make("data", "STAFF", ["DATA_SCIENCE"]);
  await make("ana", "FELLOW");
  await make("ben", "FELLOW");
  await make("mentor", "MENTOR");
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT) } });
  for (const name of ["ana", "ben"]) await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: COHORT, role: "FELLOW", ...withTracks(COHORT, { SPRING: "WEB_DEV" }) } });
  await db.routerKey.create({ data: { routerId: keyOf("ana"), kind: "MODELS", userId: ids.ana! } });
});
afterAll(async () => {
  const people = Object.values(ids);
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: [...people, keyOf("ana")] } }] } });
  await db.routerKey.deleteMany({ where: { routerId: { endsWith: RUN } } });
  await db.cohort.deleteMany({ where: { id: COHORT } });
  await db.user.deleteMany({ where: { id: { in: people } } });
  await prisma.$disconnect();
});

it("is on the entry about the change, once, and the router never gets it", async () => {
  const actorId = ids.admin!;
  expect(await setKeyState(db, router, { actorId, routerId: keyOf("ana"), state: "paused", note: "Looks shared" }, fetcher)).toEqual({ ok: true });
  expect(await saveKeyLimits(db, router, { actorId, routerId: keyOf("ana"), limits: { code: 3 }, note: "Finals are over" }, fetcher)).toEqual({ ok: true });
  expect(await written(keyOf("ana"))).toEqual([["router_key.change_asked", "Looks shared"], ["router_key.paused", null], ["router_key.limits_change_asked", "Finals are over"], ["router_key.limits_changed", null]]);
  const asked = await db.auditLog.findMany({ where: { targetId: keyOf("ana") }, select: { metadata: true } });
  expect(JSON.stringify([asked, fetcher.mock.calls])).not.toMatch(/Looks shared|Finals are over/);
});

it("is saved with what staff do about a person", async () => {
  const actorId = ids.admin!;
  const ana = { actorId, cohortId: COHORT, userId: ids.ana!, now };
  expect(await changeBadge(db, { actorId, userId: ids.ana!, change: { kind: "LEVEL", from: 1, to: 2 }, note: "Led two reviews" })).toEqual({ ok: true });
  expect(await dropFellow(db, { router, readUse }, { ...ana, note: "Took a job" }, fetcher)).toMatchObject({ ok: true });
  expect(await undoDrop(db, router, ana, fetcher)).toMatchObject({ ok: true });
  expect(await setTrack(db, { actorId, cohortId: COHORT, term: "SPRING", userIds: [ids.ana!, ids.ben!], from: "WEB_DEV", to: null, note: "Wrong list" })).toEqual({ ok: true });
  expect(await removeAccount(db, { router, pictures: null, now }, { actorId, userId: ids.ana!, note: "Asked us to" }, fetcher)).toMatchObject({ ok: true });
  expect(await written(ids.ana!)).toEqual([["badge.given", "Led two reviews"], ["cohort.dropped", "Took a job"], ["cohort.drop_undone", null], ["cohort.track_changed", "Wrong list"], ["user.closed", "Asked us to"]]);
  // One note for all of them.
  expect(await written(ids.ben!)).toEqual([["cohort.track_changed", "Wrong list"]]);
});

it("is saved with a staff role, coming and going", async () => {
  const actorId = ids.admin!;
  const userId = ids.mentor!;
  const none = { staffRoles: [], extraPermissions: [] };
  expect(await changeRoles(db, { actorId, userId, from: ["MENTOR"], to: ["MENTOR", "STAFF"], source: "admin", note: "Runs demo night" })).toEqual({ ok: true });
  expect(await changeStaffAccess(db, { actorId, userId, from: none, to: { ...none, staffRoles: ["PROGRAM"] }, note: "Invites the judges" })).toEqual({ ok: true });
  const off = { actorId, userId, from: ["MENTOR", "STAFF"] satisfies Role[], to: ["MENTOR"] satisfies Role[] };
  const look = await takeOffStaff(db, { router, scopes: router, readUse, now }, { ...off, seen: null }, fetcher);
  expect(await takeOffStaff(db, { router, scopes: router, readUse, now }, { ...off, seen: look.ok ? look.seen : "", note: "Demo night is over" }, fetcher)).toMatchObject({ ok: true, saved: true });
  const notes = await written(userId);
  expect(notes.filter(([, note]) => note)).toEqual([["user.roles_changed", "Runs demo night"], ["user.staff_access_changed", "Invites the judges"], ["user.roles_changed", "Demo night is over"]]);
});

it("is read by whoever reads the entry, and by nobody else", async () => {
  const notesFor = async (staffRoles: StaffRole[]) => {
    const { entries } = await loadAuditLog(db, { roles: ["STAFF"], staffRoles, extraPermissions: [] }, toAuditFilters({ person: ids.ana! }));
    return entries.flatMap(({ note }) => note ?? []);
  };
  expect(await notesFor(["ADMIN"])).toEqual(expect.arrayContaining(["Took a job", "Led two reviews", "Looks shared"]));
  expect(await notesFor(["WEB_DEV"])).toContain("Led two reviews");
  expect(await notesFor(["DATA_SCIENCE"])).not.toContain("Led two reviews");
  expect(await notesFor(["PROGRAM"])).toEqual([]);
});
