// Which accounts only an Admin changes, leaving staff, and getting an Admin back, against the local Postgres.

import { randomUUID } from "node:crypto";
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { modelsOf } from "../ai/model-grants";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { importPeople } from "../invitations/import";
import { emailInvitations } from "../invitations/send";
import { listEmailableInvitations, listInvitations } from "../invitations/service";
import type { StaffRole } from "../permissions";
import { rolesOf, type Role } from "../roles";
import { listPeople } from "./people";
import { removeAccount } from "./remove-account";
import { restoreAdmin } from "./restore-admin";
import { changeRoles, otherAdmins } from "./roles";
import { adminsOnly, NOT_THEIRS, ONLY_ADMINS } from "./scope";
import { LAST_ADMIN } from "./staff-access";
import { changeStaffAccess } from "./staff-service";
import { takeOffStaff } from "./take-off-staff";
import { inSemester, twoSemesters, nowTeaches } from "../dev-data/test-cohort";

// Other tests have Admins in the same database. This says that there are none.
const admins = vi.hoisted(() => ({ nobodyElse: false }));
vi.mock("./roles", async (original) => {
  const real = await original<typeof import("./roles")>();
  return { ...real, otherAdmins: async (...args: Parameters<typeof real.otherAdmins>) => (admins.nobodyElse ? 0 : real.otherAdmins(...args)) };
});

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const NOW = new Date();
const mail = (name: string) => `${name}-${RUN}@ctp-test.example`;
const login = (name: string) => `${name}-${RUN}`;
const ids: Record<string, string> = {};
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const turnsOff = vi.fn<typeof fetch>(async (address) => Response.json({ id: /\/([^/]+)\/state$/.exec(String(address))![1], state: "off" }));

async function make(name: string, role: Role, staffRoles: StaffRole[] = [], extraRoles: Role[] = []) {
  ids[name] = (await db.user.create({ data: { name, email: mail(name), githubLogin: login(name), emailVerified: true, role, extraRoles, ...(role === "STAFF" ? { staffAccess: { create: { staffRoles } } } : {}) } })).id;
}
const invite = (from: string, name: string, role: Role = "MENTOR") => db.invitation.create({ data: { email: mail(name), role, invitedById: ids[from]!, expiresAt: new Date(Date.now() + 86_400_000) } });
const rolesNow = async (name: string) => rolesOf(await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }));
const addRole = async (actor: string, name: string, role: Role) => {
  const from = await rolesNow(name);
  return changeRoles(db, { actorId: ids[actor]!, userId: ids[name]!, from, to: [...from, role], source: "admin" });
};
const remove = (actor: string, name: string) => removeAccount(db, { router, pictures: null, now: new Date() }, { actorId: ids[actor]!, userId: ids[name]! }, turnsOff);
const takeOff = (actor: string, name: string, change: { from?: Role[]; to?: Role[]; seen: string | null }, fetcher: typeof fetch = turnsOff) => takeOffStaff(db, { router, scopes: router, readUse: async () => ({ state: "unavailable" }), now: NOW }, { actorId: ids[actor]!, userId: ids[name]!, from: ["STAFF"], to: ["MENTOR"], ...change }, fetcher);

beforeAll(async () => {
  await make("admin", "STAFF", ["ADMIN"]);
  await make("program", "STAFF", ["PROGRAM", "COHORT_MANAGER"]);
  for (const name of ["plain", "ta", "waiting-ta", "old-ta"]) await make(name, "MENTOR");
  await make("owner", "EPL_PARTNER");
  await db.backendOwner.create({ data: { backend: `anthropic:p${RUN}`, userId: ids.owner! } });
  for (const [index, endsOn] of [null, new Date("2020-06-01")].entries()) {
    const cohort = await db.cohort.create({ data: { name: `Protect ${RUN} ${index}`, ...twoSemesters(`protect-${RUN}-${index}`), endsOn } });
    ids[`section${index}`] = (await db.section.create({ data: { ...inSemester(cohort.id), name: `Section ${index}`, slug: "friday" } })).id;
  }
  for (const name of ["ta", "waiting-ta"]) await db.user.update({ where: { id: ids[name]! }, data: nowTeaches("TA") });
  const place = (section: string, name: string, connected: boolean) => db.sectionMember.create({ data: { sectionId: ids[section]!, githubLogin: login(name), userId: connected ? ids[name]! : null, role: "TA" } });
  await place("section0", "ta", true);
  await place("section0", "waiting-ta", false);
  await place("section1", "old-ta", true);
});
beforeEach(() => {
  admins.nobodyElse = false;
  turnsOff.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterAll(async () => {
  const ours = { email: { endsWith: `-${RUN}@ctp-test.example` } };
  const people = (await db.user.findMany({ where: ours, select: { id: true } })).map(({ id }) => id);
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: people } }] } });
  await db.invitation.deleteMany({ where: { invitedById: { in: people } } });
  await db.cohort.deleteMany({ where: { slug: { startsWith: `protect-${RUN}` } } });
  await db.user.deleteMany({ where: { id: { in: people } } });
  await prisma.$disconnect();
});

describe("accounts that only an Admin changes", () => {
  const GUARDED = ["admin", "program", "ta", "waiting-ta", "owner"];

  it("are staff, whoever looks after a section now, and owners of model backends", async () => {
    const found = await adminsOnly(db, Object.values(ids), NOW);
    expect(Object.keys(ids).filter((name) => found.has(ids[name]!)).sort()).toEqual([...GUARDED].sort());
    const { rows } = await listPeople(db, { q: RUN });
    expect(rows.filter((row) => row.adminsOnly).map(({ name }) => name).sort()).toEqual([...GUARDED].sort());
  });

  it("stay as they are for other staff, who can change the rest", async () => {
    for (const name of ["ta", "waiting-ta"]) {
      expect(await addRole("program", name, "ALUMNI")).toEqual({ ok: false, status: 403, message: ONLY_ADMINS });
      expect(await remove("program", name)).toEqual({ ok: false, status: 403, message: ONLY_ADMINS });
    }
    expect(await remove("program", "owner")).toMatchObject({ ok: false, status: 403 });
    expect(await addRole("program", "program", "MENTOR")).toMatchObject({ ok: false, status: 403 });
    expect(await addRole("program", "old-ta", "ALUMNI")).toEqual({ ok: true });
    expect(await addRole("program", "plain", "STAFF")).toEqual({ ok: false, status: 403, message: NOT_THEIRS });
    expect(await addRole("admin", "ta", "ALUMNI")).toEqual({ ok: true });
  });

  it("are left out of a CSV upload too, and the answer says so", async () => {
    const values = { emails: [mail("waiting-ta"), mail("plain")], role: "ALUMNI" as const, expiresInDays: 14, cohortId: "", organizationId: "", seen: null };
    const upload = async (actor: string) => {
      const asked = await importPeople(db, { actorId: ids[actor]!, values, now: NOW });
      if (!asked.ok) throw new Error(asked.message);
      return importPeople(db, { actorId: ids[actor]!, values: { ...values, seen: asked.seen }, now: NOW });
    };
    expect(await upload("program")).toMatchObject({ ok: true, rows: [{ will: "nothing", why: "admins-only" }, { will: "add" }] });
    expect([await rolesNow("waiting-ta"), await rolesNow("plain")]).toEqual([["MENTOR", "TA"], ["ALUMNI", "MENTOR"]]);
    expect(await upload("admin")).toMatchObject({ ok: true, rows: [{ will: "add" }, { will: "nothing", why: "has-role" }] });
  });
});

describe("taking someone off staff", () => {
  it("says what goes, saves nothing before it's confirmed, and then takes all of it", async () => {
    await make("leaving", "STAFF", ["PROGRAM"]);
    const userId = ids.leaving!;
    await db.staffAccess.update({ where: { userId }, data: { extraPermissions: ["help.view"] } });
    await db.sectionMember.createMany({ data: [{ sectionId: ids.section0!, githubLogin: login("leaving"), userId, role: "INSTRUCTOR" }, { sectionId: ids.section1!, githubLogin: login("leaving"), role: "TA" }] });
    await db.routerKey.create({ data: { routerId: `${RUN}-leaving`, kind: "CODE", userId } });
    await db.backendOwner.create({ data: { backend: `anthropic:q${RUN}`, userId } });
    await db.modelGrant.create({ data: { userId, models: ["code", "generate", "summarize", "speak"] } });
    await invite("leaving", "sent-by-leaving");

    expect(await takeOff("program", "leaving", { seen: null })).toMatchObject({ ok: false, status: 403 });
    const asked = await takeOff("admin", "leaving", { seen: null });
    expect(asked).toMatchObject({
      ok: true,
      saved: false,
      leaves: { access: { staffRoles: ["PROGRAM"], extraPermissions: ["help.view"] }, sections: [{ role: "INSTRUCTOR" }, { role: "TA" }], keys: 1, accounts: 1, invitations: [{ who: mail("sent-by-leaving"), role: "MENTOR" }] },
    });
    expect(turnsOff).not.toHaveBeenCalled();
    expect(await rolesNow("leaving")).toEqual(["STAFF"]);

    // They sent one more, so that has to be looked at first.
    await invite("leaving", "sent-later");
    if (!asked.ok) throw new Error(asked.message);
    expect(await takeOff("admin", "leaving", { seen: asked.seen })).toMatchObject({ ok: false, status: 409 });
    expect(turnsOff).not.toHaveBeenCalled();

    const again = await takeOff("admin", "leaving", { seen: null });
    if (!again.ok) throw new Error(again.message);
    // The router doesn't confirm the key, so nothing else goes.
    expect(await takeOff("admin", "leaving", { seen: again.seen }, async () => new Response("{}", { status: 500 }))).toMatchObject({ ok: false, status: 502, message: expect.stringContaining("They're still on staff.") });
    expect(await rolesNow("leaving")).toEqual(["STAFF"]);

    expect(await takeOff("admin", "leaving", { seen: again.seen })).toMatchObject({ ok: true, saved: true });
    expect(turnsOff).toHaveBeenCalledTimes(1);
    expect(await rolesNow("leaving")).toEqual(["MENTOR"]);
    expect(await db.modelGrant.count({ where: { userId } })).toBe(0);
    expect(await modelsOf(db, { userId })).toEqual(["code", "generate", "summarize"]);
    expect((await db.auditLog.findFirst({ where: { targetId: userId, action: "router_key.grant_changed" } }))?.metadata).toEqual({ give: [], take: ["speak"] });
    expect(await db.staffAccess.count({ where: { userId } })).toBe(0);
    expect(await db.sectionMember.count({ where: { githubLogin: login("leaving") } })).toBe(0);
    expect(await db.backendOwner.count({ where: { userId } })).toBe(0);
    expect(await db.invitation.count({ where: { invitedById: userId, revokedAt: null } })).toBe(0);
    expect((await adminsOnly(db, [userId], NOW)).size).toBe(0);
    const written = await db.auditLog.findMany({ where: { targetId: userId, actorId: ids.admin! }, select: { action: true } });
    expect(written.map(({ action }) => action).sort()).toEqual(["router_backend.owner_removed", "router_key.grant_changed", "section.member_removed", "section.member_removed", "user.roles_changed", "user.staff_access_changed"]);
  });

  it("is in the audit log with the models they lose, also when nothing was saved for them", async () => {
    await make("no-list", "STAFF", ["PROGRAM"]);
    const asked = await takeOff("admin", "no-list", { seen: null });
    if (!asked.ok) throw new Error(asked.message);
    expect(await takeOff("admin", "no-list", { seen: asked.seen })).toMatchObject({ ok: true, saved: true });
    expect((await db.auditLog.findMany({ where: { targetId: ids["no-list"]!, action: "router_key.grant_changed" } })).map(({ metadata }) => metadata)).toEqual([{ give: [], take: expect.arrayContaining(["vision", "speak", "safety"]) }]);
  });

  it("isn't for yourself, or for someone who isn't on staff", async () => {
    expect(await takeOff("admin", "admin", { seen: null })).toMatchObject({ ok: false, status: 409 });
    expect(await takeOff("admin", "old-ta", { from: await rolesNow("old-ta"), seen: null })).toMatchObject({ ok: false, status: 409 });
  });
});

it("keeps the models of someone whose other roles change", async () => {
  await make("granted", "FELLOW");
  await db.modelGrant.create({ data: { userId: ids.granted!, models: ["speak"] } });
  expect(await addRole("admin", "granted", "ALUMNI")).toEqual({ ok: true });
  expect(await modelsOf(db, { userId: ids.granted! })).toEqual(["speak"]);
});

describe("the last Admin", () => {
  it("stays one: not by giving it up, not by leaving staff, and not by a removed account", async () => {
    await make("second", "STAFF", ["ADMIN"]);
    expect(await otherAdmins(db, ids.admin!)).toBeGreaterThan(0);
    admins.nobodyElse = true;
    const giveUp = () => changeStaffAccess(db, { actorId: ids.second!, userId: ids.second!, from: { staffRoles: ["ADMIN"], extraPermissions: [] }, to: { staffRoles: [], extraPermissions: [] } });
    expect(await giveUp()).toEqual({ ok: false, status: 403, message: LAST_ADMIN });
    expect(await takeOff("admin", "second", { seen: null })).toEqual({ ok: false, status: 409, message: LAST_ADMIN });
    expect(await remove("admin", "second")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(LAST_ADMIN) });
    admins.nobodyElse = false;
    expect(await giveUp()).toEqual({ ok: true });
  });

  it("is left when two Admins remove each other at once", async () => {
    await make("pair-a", "STAFF", ["ADMIN"]);
    await make("pair-b", "STAFF", ["ADMIN"]);
    const results = await Promise.all([remove("pair-a", "pair-b"), remove("pair-b", "pair-a")]);
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await db.staffAccess.count({ where: { userId: { in: [ids["pair-a"]!, ids["pair-b"]!] }, staffRoles: { has: "ADMIN" } } })).toBe(1);
  });

  it("can be brought back for someone on staff, and only them", async () => {
    await make("restored", "STAFF", ["WEB_DEV"]);
    expect(await restoreAdmin(db, `@${login("restored").toUpperCase()}`, { save: false })).toEqual({ ok: true, name: "restored", changed: true });
    expect((await db.staffAccess.findUniqueOrThrow({ where: { userId: ids.restored! } })).staffRoles).toEqual(["WEB_DEV"]);
    expect(await restoreAdmin(db, login("restored"), { save: true })).toMatchObject({ ok: true, changed: true });
    expect((await db.staffAccess.findUniqueOrThrow({ where: { userId: ids.restored! } })).staffRoles).toEqual(["ADMIN", "WEB_DEV"]);
    expect(await restoreAdmin(db, login("restored"), { save: true })).toMatchObject({ ok: true, changed: false });
    expect(await db.auditLog.count({ where: { targetId: ids.restored!, action: "user.staff_access_changed", actorId: null } })).toBe(1);
    for (const name of ["plain", "nobody"]) expect(await restoreAdmin(db, login(name), { save: true })).toMatchObject({ ok: false });
  });
});

describe("an invitation whose sender can't give that role now", () => {
  it("says so in the list, isn't emailed, and doesn't stop a new one", async () => {
    await make("changed", "STAFF", ["PROGRAM"]);
    const { id } = await invite("changed", "newcomer");
    const listed = async () => (await listInvitations(db, { status: "pending", now: NOW })).rows.find((row) => row.id === id)?.works;
    const canEmail = async () => (await listEmailableInvitations(db, NOW)).some((row) => row.id === id);
    expect([await listed(), await canEmail()]).toEqual([true, true]);
    await db.staffAccess.update({ where: { userId: ids.changed! }, data: { staffRoles: ["WEB_DEV"] } });
    expect([await listed(), await canEmail()]).toEqual([false, false]);
    const send = vi.fn();
    expect(await emailInvitations(db, { actorId: ids.admin!, ids: [id], mailer: { send }, config: { secret: "made-up", baseURL: "https://ctp.example" }, now: NOW })).toMatchObject({ sent: [], failed: [{ id }] });
    expect(send).not.toHaveBeenCalled();
    const values = { emails: [mail("newcomer")], role: "MENTOR" as const, expiresInDays: 14, cohortId: "", organizationId: "", seen: null };
    expect(await importPeople(db, { actorId: ids.admin!, values, now: NOW })).toMatchObject({ rows: [{ will: "invite" }] });
  });
});
