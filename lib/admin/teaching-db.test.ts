// Instructors and TAs against the local Postgres: who makes them, what an instructor then changes, and what an
// invitation brings along. Everything has a suffix of this run, and is removed at the end.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { CodeUse } from "../ai/code-use";
import { PrismaClient } from "../../generated/prisma-node/client";
import { applySignInGrant } from "../auth/hooks";
import type { Db } from "../auth/store";
import { listBadgeHolders } from "../badges/service";
import { createAdapter } from "../db";
import { inSemester, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { loadHomeworkViewer } from "../homework/access";
import { saveSections, sectionsSchema } from "../homework/sections";
import { NO_EXTRAS, type GrantExtras } from "../invitations/extras";
import { changeGrant } from "../invitations/grant";
import { storedAccess, type StaffAccess, type StaffRole, type TrackName } from "../permissions";
import { rolesOf, type Role } from "../roles";
import { loadTaughtTeams, loadTeams, saveTeam } from "../teams/service";
import type { Teaching } from "../teaching";
import { badgeRefusal, loadManager } from "./managers";
import { NOT_THEIRS } from "./scope";
import { NEEDS_SOMEONE_ELSE } from "./staff-access";
import { takeOffStaff } from "./take-off-staff";
import { changeTeaching, trackTeaching } from "./teaching";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for the teaching tests (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const [NOW, OTHER] = [`teach-${RUN}`, `teach-${RUN}-other`];
const ids: Record<string, string> = {};
const login = (name: string) => `teach-${name}-${RUN}`.toLowerCase();
const mail = (name: string) => `${login(name)}@ctp-test.example`;

const make = async (name: string, role: Role | null, { staffRoles = [], teaches }: { staffRoles?: StaffRole[]; teaches?: Partial<Teaching> } = {}) => {
  const extraRoles = (["INSTRUCTOR", "TA"] as const).filter((each) => teaches?.[each]?.length && each !== role);
  const tracks = teaches && { create: { instructor: teaches.INSTRUCTOR ?? [], ta: teaches.TA ?? [] } };
  ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: mail(name), githubLogin: login(name), emailVerified: true, role, extraRoles, teachingTracks: tracks, ...(role === "STAFF" ? { staffAccess: { create: { staffRoles } } } : {}) } })).id;
};
const fellow = async (name: string, track: TrackName | null, cohortId = NOW) => {
  if (!ids[name]) await make(name, "FELLOW");
  await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(cohortId, { SPRING: track }) } });
};
const rolesNow = async (name: string) => rolesOf(await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }));
const none: Teaching = { INSTRUCTOR: [], TA: [] };
const teach = (actor: string, name: string, from: Partial<Teaching>, to: Partial<Teaching>) => changeTeaching(db, { actorId: ids[actor]!, userId: ids[name]!, from: { ...none, ...from }, to: { ...none, ...to } });
const manager = async (name: string) => (await loadManager(db, ids[name]!))!;
const readCodeUse = async () => ({ state: "ok" as const, keys: [], models: [{ id: `${RUN}-owls`, name: "owls", state: "paused" as const }] });

beforeAll(async () => {
  await make("admin", "STAFF", { staffRoles: ["ADMIN"] });
  await make("web", "STAFF", { staffRoles: ["WEB_DEV"] });
  await db.staffAccess.update({ where: { userId: ids.web! }, data: { extraPermissions: ["web_dev.staff"] } });
  await make("program", "STAFF", { staffRoles: ["PROGRAM"] });
  await make("instructor", "INSTRUCTOR", { teaches: { INSTRUCTOR: ["WEB_DEV"] } });
  await make("noPlace", "INSTRUCTOR", { teaches: { INSTRUCTOR: ["WEB_DEV"] } });
  await make("noRole", "MENTOR");
  await make("ta", "TA", { teaches: { TA: ["WEB_DEV"] } });
  for (const slug of [NOW, OTHER]) await db.cohort.create({ data: { name: slug, ...twoSemesters(slug) } });
  await fellow("ana", "WEB_DEV");
  await fellow("dee", "DATA_SCIENCE");
  await fellow("oli", "WEB_DEV", OTHER);
  await fellow("two", "WEB_DEV");
  await fellow("two", "WEB_DEV", OTHER);
  await fellow("waits", null);
  const file = { semester: NOW, sections: [{ name: "Friday", slug: "friday", classes: [{ week: 1, startsAt: "2027-02-05T20:00:00Z" }], members: [{ github: login("ana"), role: "FELLOW" }, { github: login("instructor"), role: "INSTRUCTOR" }, { github: login("noRole"), role: "INSTRUCTOR" }, { github: login("ta"), role: "TA" }] }] };
  expect(await saveSections(db, sectionsSchema.parse(file))).toMatchObject({ ok: true, withoutRole: [{ login: login("noRole"), role: "INSTRUCTOR", track: "WEB_DEV" }] });
  await saveTeam(db, { actorId: ids.web!, id: null, cohortId: NOW, term: "SPRING", track: "WEB_DEV", name: "Owls", sectionId: null, project: "", projectUrl: "" });
  const team = await db.team.findFirstOrThrow({ where: { ...inSemester(NOW), name: "Owls" } });
  await db.routerKey.create({ data: { routerId: `${RUN}-owls`, kind: "MODELS", teamId: team.id, environment: "PRODUCTION" } });
});
afterAll(async () => {
  const people = (await db.user.findMany({ where: { email: { endsWith: `-${RUN}@ctp-test.example` } }, select: { id: true } })).map(({ id }) => id);
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: people } }, { targetId: { in: people } }] } });
  await db.routerKey.deleteMany({ where: { routerId: { startsWith: RUN } } });
  await db.invitation.deleteMany({ where: { invitedById: { in: people } } });
  await db.cohort.deleteMany({ where: { id: { in: [NOW, OTHER] } } });
  await db.user.deleteMany({ where: { id: { in: people } } });
  await prisma.$disconnect();
});

describe("making someone an instructor or a TA", () => {
  it("is for whoever manages the staff of that track, one track at a time", async () => {
    for (const actor of ["program", "instructor", "ana"]) expect(await teach(actor, "noRole", {}, { TA: ["WEB_DEV"] }), actor).toMatchObject({ ok: false, status: 403 });
    expect(await teach("web", "noRole", {}, { TA: ["DATA_SCIENCE"] })).toMatchObject({ ok: false, status: 403, message: "Only the people who manage data science staff can do this." });
    expect(await teach("web", "noRole", {}, { TA: ["WEB_DEV"] })).toEqual({ ok: true });
    expect(await rolesNow("noRole")).toEqual(["TA", "MENTOR"]);
    // From a page that was open before.
    expect(await teach("web", "noRole", {}, { INSTRUCTOR: ["WEB_DEV"] })).toMatchObject({ ok: false, status: 409 });
    expect(await teach("web", "noRole", { TA: ["WEB_DEV"] }, {})).toEqual({ ok: true });
    expect(await rolesNow("noRole")).toEqual(["MENTOR"]);
    const written = await db.auditLog.findMany({ where: { targetId: ids.noRole!, action: "user.teaching_changed" }, orderBy: { createdAt: "asc" }, select: { actorId: true, metadata: true, scopes: true } });
    expect(written).toMatchObject([{ actorId: ids.web, metadata: { from: [], to: ["TA.WEB_DEV"] }, scopes: ["track:WEB_DEV"] }, { metadata: { from: ["TA.WEB_DEV"], to: [] } }]);
  });

  it("isn't for yourself, who can only step back", async () => {
    expect(await teach("web", "web", {}, { INSTRUCTOR: ["WEB_DEV"] })).toEqual({ ok: false, status: 403, message: NEEDS_SOMEONE_ELSE });
    expect(await teach("admin", "web", {}, { INSTRUCTOR: ["WEB_DEV"] })).toEqual({ ok: true });
    expect(await rolesNow("web")).toEqual(["STAFF", "INSTRUCTOR"]);
    expect(await teach("web", "web", { INSTRUCTOR: ["WEB_DEV"] }, {})).toEqual({ ok: true });
  });

  it("shows on the track's page, with who is in a section without the role", async () => {
    const mine = (people: { name: string }[]) => people.filter(({ name }) => name.endsWith(RUN)).map(({ name }) => name.replace(` ${RUN}`, ""));
    const { INSTRUCTOR, TA, waiting } = await trackTeaching(db, "WEB_DEV");
    expect([mine(INSTRUCTOR), mine(TA), mine(waiting)]).toEqual([["instructor", "noPlace"], ["ta"], ["noRole"]]);
    expect(INSTRUCTOR.find(({ id }) => id === ids.instructor)!.sections).toEqual(["Friday"]);
    expect(mine((await trackTeaching(db, "DATA_SCIENCE")).INSTRUCTOR)).toEqual([]);
  });
});

describe("what an instructor changes", () => {
  it("is their own track's, where they teach it now", async () => {
    const mine = await manager("instructor");
    expect(mine.teaches).toEqual([{ ...inSemester(NOW), track: "WEB_DEV" }]);
    const may = async (name: string) => (await badgeRefusal(db, mine, ids[name]!)) === null;
    expect(Object.fromEntries(await Promise.all(["ana", "dee", "oli", "two", "waits", "ta"].map(async (name) => [name, await may(name)])))).toEqual({ ana: true, dee: false, oli: false, two: false, waits: false, ta: false });
    const list = await listBadgeHolders(db, { filters: { q: RUN }, manager: mine, taught: true });
    // Someone with a place elsewhere too is on the list, and only staff change their badges.
    expect(list.rows.map(({ id, mine: theirs }) => [id, theirs])).toEqual([[ids.ana, true], [ids.two, false]]);
  });

  it("is nothing without a place, without the role, or as a TA", async () => {
    for (const name of ["noPlace", "noRole", "ta"]) expect(await loadManager(db, ids[name]!), name).toBeNull();
  });

  it("ends with the semester", async () => {
    await db.cohort.update({ where: { id: NOW }, data: { endsOn: new Date("2020-06-01") } });
    try {
      expect(await loadManager(db, ids.instructor!)).toBeNull();
    } finally {
      await db.cohort.update({ where: { id: NOW }, data: { endsOn: null } });
    }
  });

  it("has teams of their track, and says that a team has a key without saying which", async () => {
    const add = (track: TrackName, cohortId: string) => saveTeam(db, { actorId: ids.instructor!, id: null, cohortId, term: "SPRING", track, name: `New ${track}`, sectionId: null, project: "", projectUrl: "" });
    expect(await add("WEB_DEV", NOW)).toMatchObject({ ok: true });
    expect(await add("DATA_SCIENCE", NOW)).toMatchObject({ ok: false, status: 403 });
    expect(await add("WEB_DEV", OTHER)).toMatchObject({ ok: false, status: 403 });
    const [page, ...rest] = await loadTaughtTeams(db, await manager("instructor"), readCodeUse);
    expect(rest).toEqual([]);
    expect(page).toMatchObject({ mine: ["WEB_DEV"] });
    expect(page!.teams.find(({ name }) => name === "Owls")!.keys).toEqual([{ routerId: null, environment: "PRODUCTION", stopped: "is paused", partner: false }]);
    expect(JSON.stringify(page)).not.toContain(`${RUN}-owls`);
    const forStaff = await loadTeams(db, await manager("web"), NOW, "SPRING");
    expect(forStaff!.teams.find(({ name }) => name === "Owls")!.keys).toMatchObject([{ routerId: `${RUN}-owls` }]);
  });
});

it("doesn't let someone teach where they're a fellow", async () => {
  await make("student", "FELLOW", { teaches: { TA: ["WEB_DEV"] } });
  const { id } = await db.section.create({ data: { ...inSemester(NOW), name: "Monday", slug: "monday", members: { create: { githubLogin: login("student"), userId: ids.student!, role: "FELLOW" } } } });
  await db.sectionMember.create({ data: { section: { connect: { semesterId_slug: { semesterId: inSemester(NOW).semesterId, slug: "friday" } } }, githubLogin: login("student"), user: { connect: { id: ids.student! } }, role: "TA" } });
  const places = async () => (await loadHomeworkViewer(db, { id: ids.student!, githubLogin: login("student") })).places.map(({ role }) => role);
  expect(await places()).toEqual(["FELLOW"]);
  await db.section.delete({ where: { id } });
  expect(await places()).toEqual(["TA"]);
});

describe("a section's track", () => {
  const file = (slug: string, track: string) => sectionsSchema.parse({ semester: OTHER, sections: [{ name: slug, slug, track, classes: [{ week: 1, startsAt: "2027-02-05T20:00:00Z" }], members: [{ github: login("ta"), role: "TA" }] }] });

  it("stays, and a place in the other track takes the role there", async () => {
    expect(await saveSections(db, file("data", "data-science"))).toMatchObject({ ok: true, withoutRole: [{ role: "TA", track: "DATA_SCIENCE" }] });
    expect(await saveSections(db, file("data", "web-dev"))).toMatchObject({ ok: false, message: expect.stringContaining("another track already") });
    const viewer = await loadHomeworkViewer(db, { id: ids.ta!, githubLogin: login("ta") });
    expect(viewer.places.map(({ cohortId }) => cohortId)).toEqual([NOW]);
  });
});

describe("what comes with an invitation", () => {
  const invite = (name: string, role: Role, extras: Partial<GrantExtras>, from = "admin") => db.invitation.create({ data: { email: mail(name), githubLogin: login(name), role, ...NO_EXTRAS, ...extras, invitedById: ids[from]!, expiresAt: new Date(Date.now() + 86_400_000) } });
  const accept = async (name: string) => {
    await make(name, null);
    const session = await db.session.create({ data: { userId: ids[name]!, token: randomUUID(), expiresAt: new Date(Date.now() + 86_400_000) } });
    return applySignInGrant({ db, bootstrapStaffLogins: [], hasStaff: async () => true, now: () => new Date() }, { userId: ids[name]!, method: "github", sessionId: session.id });
  };
  const change = (actor: string, invitationId: string, from: Partial<GrantExtras>, to: Partial<GrantExtras>) => changeGrant(db, { actorId: ids[actor]!, invitationId, from: { ...NO_EXTRAS, ...from }, to: { ...NO_EXTRAS, ...to }, now: new Date() });
  const access = async (name: string): Promise<StaffAccess> => storedAccess(await db.staffAccess.findUnique({ where: { userId: ids[name]! } }));

  it("is there from the first sign-in, as it was changed last", async () => {
    const { id } = await invite("new-staff", "STAFF", { staffRoles: ["PROGRAM"] });
    expect(await change("web", id, { staffRoles: ["PROGRAM"] }, { staffRoles: ["WEB_DEV"] })).toMatchObject({ ok: false, status: 403, message: NOT_THEIRS });
    expect(await change("admin", id, {}, { staffRoles: ["WEB_DEV"] })).toMatchObject({ ok: false, status: 409 });
    expect(await change("admin", id, { staffRoles: ["PROGRAM"] }, { staffRoles: ["WEB_DEV"], extraPermissions: ["billing.view"], instructorTracks: ["WEB_DEV"] })).toEqual({ ok: true });
    expect(await accept("new-staff")).toBeNull();
    expect(await rolesNow("new-staff")).toEqual(["STAFF", "INSTRUCTOR"]);
    expect(await access("new-staff")).toEqual({ staffRoles: ["WEB_DEV"], extraPermissions: ["billing.view"] });
    expect(await db.teachingTracks.findUnique({ where: { userId: ids["new-staff"]! } })).toMatchObject({ instructor: ["WEB_DEV"], ta: [] });
    const actions = (await db.auditLog.findMany({ where: { targetId: { in: [id, ids["new-staff"]!] } }, select: { action: true } })).map(({ action }) => action).sort();
    expect(actions).toEqual(["invitation.accepted", "invitation.changed", "user.role_changed", "user.staff_access_changed", "user.teaching_changed"]);
    // It's done, so nothing about it changes anymore.
    expect(await change("admin", id, { staffRoles: ["WEB_DEV"] }, {})).toMatchObject({ ok: false, status: 404 });
  });

  it("is nothing but the role when nothing was picked", async () => {
    await invite("bare", "STAFF", {});
    expect(await accept("bare")).toBeNull();
    expect([await rolesNow("bare"), await access("bare")]).toEqual([["STAFF"], { staffRoles: [], extraPermissions: [] }]);
  });

  it("makes a TA of the track it says", async () => {
    await invite("new-ta", "TA", { taTracks: ["WEB_DEV"] }, "web");
    expect(await accept("new-ta")).toBeNull();
    expect(await rolesNow("new-ta")).toEqual(["TA"]);
    expect(await access("new-ta")).toEqual({ staffRoles: [], extraPermissions: [] });
  });

  it("doesn't work once its sender can't give all of it", async () => {
    await make("was-admin", "STAFF", { staffRoles: ["ADMIN"] });
    await invite("late", "STAFF", { staffRoles: ["PROGRAM"] }, "was-admin");
    await invite("late-ta", "TA", { taTracks: ["DATA_SCIENCE"] }, "was-admin");
    await db.staffAccess.update({ where: { userId: ids["was-admin"]! }, data: { staffRoles: ["WEB_DEV"] } });
    for (const name of ["late", "late-ta"]) {
      expect(await accept(name), name).not.toBeNull();
      expect(await rolesNow(name)).toEqual([]);
    }
  });
});

it("leaves an instructor their sections and their own keys when they leave staff", async () => {
  await make("both", "STAFF", { staffRoles: ["WEB_DEV"], teaches: { INSTRUCTOR: ["WEB_DEV"] } });
  const { id: sectionId } = await db.section.findFirstOrThrow({ where: { ...inSemester(NOW), slug: "friday" } });
  await db.sectionMember.create({ data: { sectionId, githubLogin: login("both"), userId: ids.both!, role: "INSTRUCTOR" } });
  await db.routerKey.create({ data: { routerId: `${RUN}-both`, kind: "CODE", userId: ids.both! } });
  // A made-up router, whose list says what the key works for.
  let can = ["code", "generate", "speak"];
  let answers = false;
  const router = vi.fn<typeof fetch>(async (_, init) => {
    if (!answers) return new Response("{}", { status: 404 });
    can = (JSON.parse(String(init?.body)) as { scopes: string[] }).scopes;
    return Response.json({ id: `${RUN}-both`, scopes: can });
  });
  const readUse = async (): Promise<CodeUse> => ({ state: "ok", listed: [`${RUN}-both`], keys: [{ id: `${RUN}-both`, name: "Laptop", used: 0, limit: 5, can }], models: [] });
  const admin = { url: "https://router.example/admin/keys", token: "made-up-token" };
  const takeOff = (seen: string | null) => takeOffStaff(db, { router: admin, scopes: admin, readUse, now: new Date() }, { actorId: ids.admin!, userId: ids.both!, from: ["STAFF", "INSTRUCTOR"], to: ["INSTRUCTOR"], seen }, router);
  const asked = await takeOff(null);
  if (!asked.ok || asked.saved) throw new Error("nothing was asked");
  expect(asked.leaves).toMatchObject({ sections: [], keys: 0, stays: { sections: [expect.stringContaining("Friday")], keys: 1 } });
  // The key works for more than they may use afterwards, so without the router they stay on staff.
  expect(await takeOff(asked.seen)).toMatchObject({ ok: false, message: expect.stringContaining("They're still on staff. If it can't wait, take away their staff roles first.") });
  expect([await rolesNow("both"), can]).toEqual([["STAFF", "INSTRUCTOR"], ["code", "generate", "speak"]]);
  answers = true;
  expect(await takeOff(asked.seen)).toMatchObject({ ok: true, saved: true });
  expect(can).toEqual(["code", "generate"]);
  expect(router.mock.calls.map(([address]) => String(address)).every((address) => address.endsWith(`/${RUN}-both/scopes`))).toBe(true);
  expect([await rolesNow("both"), await db.sectionMember.count({ where: { userId: ids.both! } }), await db.staffAccess.count({ where: { userId: ids.both! } })]).toEqual([["INSTRUCTOR"], 1, 0]);
  expect((await manager("both")).teaches).toHaveLength(1);
});

it("waits for the first key of an instructor who leaves staff", async () => {
  await make("keyless", "STAFF", { staffRoles: ["WEB_DEV"], teaches: { INSTRUCTOR: ["WEB_DEV"] } });
  const { id: sectionId } = await db.section.findFirstOrThrow({ where: { ...inSemester(NOW), slug: "friday" } });
  await db.sectionMember.create({ data: { sectionId, githubLogin: login("keyless"), userId: ids.keyless!, role: "INSTRUCTOR" } });
  // Without a key there's nothing to ask the router.
  const never = vi.fn<typeof fetch>(async () => new Response("{}", { status: 500 }));
  const takeOff = (seen: string | null) => takeOffStaff(db, { router: null, scopes: null, readUse: async () => ({ state: "unavailable" }), now: new Date() }, { actorId: ids.admin!, userId: ids.keyless!, from: ["STAFF", "INSTRUCTOR"], to: ["INSTRUCTOR"], seen }, never);
  const asked = await takeOff(null);
  if (!asked.ok || asked.saved) throw new Error("nothing was asked");
  // Someone else on staff pressed Create key a moment ago, and the router didn't answer yet.
  const { id: making } = await db.auditLog.create({ data: { actorId: ids.admin!, action: "router_key.create_asked", targetType: "user", targetId: ids.keyless!, metadata: {} }, select: { id: true } });
  expect(await takeOff(asked.seen)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("being made") });
  expect(await rolesNow("keyless")).toEqual(["STAFF", "INSTRUCTOR"]);
  await db.auditLog.create({ data: { actorId: ids.admin!, action: "router_key.create_refused", targetType: "user", targetId: ids.keyless!, metadata: { asked: making } } });
  expect(await takeOff(asked.seen)).toMatchObject({ ok: true, saved: true });
  expect(await rolesNow("keyless")).toEqual(["INSTRUCTOR"]);
  expect(never).not.toHaveBeenCalled();
});
