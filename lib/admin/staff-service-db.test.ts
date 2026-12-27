// Staff roles against a real database: who can change them, and whose badges and keys they open.

import { randomUUID } from "node:crypto";
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { permissionsOf, storedAccess, type StaffAccess, type StaffRole, type TrackName, type Who } from "../permissions";
import type { Role } from "../roles";
import { changeRoles, loadWho } from "./roles";
import { badgeRefusal } from "./managers";
import { keyRefusal, NOT_THEIRS, OTHER_TRACK, routerKeyRefusal } from "./scope";
import { changeStaffAccess } from "./staff-service";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const ids: Record<string, string> = {};
const has = (...staffRoles: StaffRole[]): StaffAccess => ({ staffRoles, extraPermissions: [] });

const make = async (name: string, role: Role, more: { staffRoles?: StaffRole[]; tracks?: (TrackName | null | undefined)[] } = {}) => {
  const { staffRoles = [], tracks = [] } = more;
  ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `staff-${name}-${RUN}@ctp-test.example`, role, emailVerified: true, ...(role === "STAFF" ? { staffAccess: { create: { staffRoles } } } : {}) } })).id;
  for (const [index, track] of tracks.entries()) if (track !== undefined) await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: ids[`cohort${index}`]!, role: "FELLOW", ...withTracks(ids[`cohort${index}`]!, { SPRING: track }) } });
};
const access = async (name: string) => storedAccess((await db.staffAccess.findUnique({ where: { userId: ids[name]! } })));
const change = (actor: string, name: string, from: StaffAccess, to: StaffAccess) => changeStaffAccess(db, { actorId: ids[actor]!, userId: ids[name]!, from, to });
const who = async (name: string): Promise<Who> => (await loadWho(db, ids[name]!))!;

beforeAll(async () => {
  // The first one is over.
  for (const index of [0, 1, 2]) ids[`cohort${index}`] = (await db.cohort.create({ data: { name: `Staff ${RUN} ${index}`, ...twoSemesters(`staff-${RUN}-${index}`), endsOn: index === 0 ? new Date("2020-06-01") : null } })).id;
  await make("me", "STAFF", { staffRoles: ["ADMIN", "WEB_DEV"] });
  await make("ds", "STAFF", { staffRoles: ["DATA_SCIENCE"] });
  await make("new", "STAFF");
  await make("web", "FELLOW", { tracks: [undefined, "WEB_DEV"] });
  await make("data", "FELLOW", { tracks: [undefined, "DATA_SCIENCE"] });
  await make("moved", "FELLOW", { tracks: ["WEB_DEV", "DATA_SCIENCE"] });
  await make("none", "FELLOW", { tracks: [undefined, null] });
  await make("both", "FELLOW", { tracks: [undefined, "WEB_DEV", "DATA_SCIENCE"] });
  await db.routerKey.create({ data: { routerId: `${RUN}-data`, kind: "CODE", userId: ids.data! } });
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.user.deleteMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } } });
  await db.cohort.deleteMany({ where: { slug: { startsWith: `staff-${RUN}` } } });
  await prisma.$disconnect();
});

describe("whose fellow it is", () => {
  it("goes by every track they're in now, not one that's over, and nobody's track is anyone's", async () => {
    const [me, ds, none] = [await who("me"), await who("ds"), await who("new")];
    const badges = async (someone: Who) => Object.fromEntries(await Promise.all(["web", "data", "moved", "none", "both"].map(async (name) => [name, (await badgeRefusal(db, { ...someone, teaches: [] }, ids[name]!)) === null])));
    expect(await badges(me)).toEqual({ web: true, data: false, moved: false, none: true, both: false });
    expect(await badges(ds)).toEqual({ web: false, data: true, moved: true, none: true, both: false });
    expect(await badges(none)).toEqual({ web: false, data: false, moved: false, none: false, both: false });
  });

  it("goes for keys too, and an Admin alone looks after the ones of staff and of nobody", async () => {
    const [me, ds] = [await who("me"), await who("ds")];
    expect(await routerKeyRefusal(db, me, `${RUN}-data`)).toBe(OTHER_TRACK);
    expect(await routerKeyRefusal(db, ds, `${RUN}-data`)).toBeNull();
    expect(await keyRefusal(db, me, ids.new!)).toBeNull();
    expect(await keyRefusal(db, ds, ids.new!)).toBe(NOT_THEIRS);
    expect(await routerKeyRefusal(db, ds, `${RUN}-nobody`)).toBe(NOT_THEIRS);
    expect(await routerKeyRefusal(db, me, `${RUN}-nobody`)).toBeNull();
  });
});

describe("changing staff roles", () => {
  it("is for an Admin, is written down, and refuses a page that was out of date", async () => {
    expect(await change("ds", "new", has(), has("DATA_SCIENCE"))).toMatchObject({ ok: false, status: 403 });
    expect(await change("web", "new", has(), has("ADMIN"))).toMatchObject({ ok: false, status: 403 });
    expect(await change("me", "new", has(), has("PROGRAM"))).toEqual({ ok: true });
    expect(await access("new")).toEqual(has("PROGRAM"));
    expect(await change("me", "new", has(), has("WEB_DEV"))).toMatchObject({ ok: false, status: 409 });
    expect(await db.auditLog.findMany({ where: { targetId: ids.new!, action: "user.staff_access_changed" }, select: { actorId: true, metadata: true } })).toEqual([{ actorId: ids.me, metadata: { from: [], to: ["PROGRAM"] } }]);
  });

  it("never gives someone more by their own hand, or anything to someone who isn't staff", async () => {
    expect(await change("me", "me", has("ADMIN", "WEB_DEV"), has("ADMIN", "WEB_DEV", "DATA_SCIENCE"))).toMatchObject({ ok: false, status: 403 });
    expect(await change("me", "web", has(), has("WEB_DEV"))).toMatchObject({ ok: false, status: 409 });
    // A row alone gives nothing.
    await db.staffAccess.create({ data: { userId: ids.web!, staffRoles: ["ADMIN"] } });
    expect(permissionsOf(await who("web")).size).toBe(0);
    await db.staffAccess.delete({ where: { userId: ids.web! } });
  });

  it("lets data science staff change nobody's account", async () => {
    expect(await changeRoles(db, { actorId: ids.ds!, userId: ids.data!, from: ["FELLOW"], to: ["ALUMNI"], source: "admin" })).toMatchObject({ ok: false, status: 403 });
  });
});
