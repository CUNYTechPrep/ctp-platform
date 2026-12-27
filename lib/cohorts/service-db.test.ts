// Cohorts against the local Postgres (DATABASE_URL): who can change what, what a change does and what it leaves
// alone. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { changeRoles, loadWho } from "../admin/roles";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { createInvitation } from "../invitations/service";
import type { StaffRole, TrackName, Who } from "../permissions";
import { rolesOf, type Role } from "../roles";
import type { CohortInput } from "./cohorts";
import { finishCohort, listCohorts, loadCohort, saveCohort, setMember, setPartner, setTrack } from "./service";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const ids: Record<string, string> = {};
const cohorts: Record<string, { id: string; slug: string }> = {};
const now = new Date("2094-03-10T17:00:00Z");
const DENIED = { ok: false, status: 403 };

const make = async (name: string, role: Role, staffRoles: StaffRole[] = [], extraRoles: Role[] = []) =>
  (ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `cohort-${name}-${RUN}@ctp-test.example`, role, extraRoles, emailVerified: true, ...(role === "STAFF" ? { staffAccess: { create: { staffRoles } } } : {}) } })).id);
const cohort = async (name: string, endsOn: string | null = null) => (cohorts[name] = await db.cohort.create({ data: { name: `${name} ${RUN}`, slug: `${name}-${RUN}`, season: "SPRING", year: 2094, endsOn: endsOn ? new Date(endsOn) : null }, select: { id: true, slug: true } }));
const put = (name: string, into: string, track: TrackName | null = null, role: Role = "FELLOW") => db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: cohorts[into]!.id, role, track } });
const who = async (name: string): Promise<Who> => (await loadWho(db, ids[name]!))!;
const page = async (name: string, reader = "admin") => (await loadCohort(db, await who(reader), cohorts[name]!.slug, now))!;
const names = (people: { name: string }[]) => people.map(({ name }) => name.replace(` ${RUN}`, ""));
const by = (actor: string, into: string) => ({ actorId: ids[actor]!, cohortId: cohorts[into]!.id, now });
const entries = (action: string, targetId: string) => db.auditLog.findMany({ where: { action, targetId }, select: { actorId: true, metadata: true } });
const accountRoles = async (name: string) => rolesOf(await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }));

beforeAll(async () => {
  await make("admin", "STAFF", ["ADMIN"]);
  await make("manager", "STAFF", ["COHORT_MANAGER"]);
  await make("web", "STAFF", ["WEB_DEV"]);
  await make("program", "STAFF", ["PROGRAM"]);
  for (const name of ["ana", "ben", "cy", "dee", "ta"]) await make(name, "FELLOW");
  await make("alum", "ALUMNI");
  await make("mentor", "MENTOR");
  await make("pat", "EPL_PARTNER");
  await cohort("now");
  await cohort("over", "2094-03-10");
  await cohort("old", "2093-05-10");
  const section = await db.section.create({ data: { cohortId: cohorts.now!.id, name: "Friday", slug: "friday" } });
  await db.sectionMember.create({ data: { sectionId: section.id, githubLogin: `cohort-ta-${RUN}`, userId: ids.ta!, role: "TA" } });
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.cohort.deleteMany({ where: { year: 2094, OR: [{ slug: { endsWith: RUN } }, { name: { endsWith: RUN } }] } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

describe("a cohort's name and days", () => {
  const input = (more: Partial<CohortInput> = {}): CohortInput => ({ id: null, name: `Typed ${RUN}`, season: "SUMMER", year: 2094, startsOn: "2094-06-01", endsOn: "", ...more });

  it("are for whoever looks after cohorts, and are written down", async () => {
    for (const actor of ["web", "program", "ana"]) expect(await saveCohort(db, { actorId: ids[actor]!, ...input() })).toMatchObject(DENIED);
    const made = await saveCohort(db, { actorId: ids.manager!, ...input() });
    if (!made.ok) throw new Error(made.message);
    const again = await saveCohort(db, { actorId: ids.manager!, ...input() });
    expect(again.ok && again.slug).not.toBe(made.slug);
    const { id } = await db.cohort.findUniqueOrThrow({ where: { slug: made.slug } });
    expect(await saveCohort(db, { actorId: ids.manager!, ...input({ id, name: `Renamed ${RUN}`, endsOn: "2094-08-01" }) })).toEqual({ ok: true, slug: made.slug });
    expect((await listCohorts(db, now)).find(({ slug }) => slug === made.slug)).toEqual({ slug: made.slug, name: `Renamed ${RUN}`, startsOn: "2094-06-01", endsOn: "2094-08-01", when: "coming", people: 0, tracks: { WEB_DEV: 0, DATA_SCIENCE: 0 }, noTrack: 0, partners: 0 });
    expect(await entries("cohort.changed", id)).toEqual([{ actorId: ids.manager, metadata: { cohortId: id, from: { name: `Typed ${RUN}`, startsOn: "2094-06-01", endsOn: null }, to: { name: `Renamed ${RUN}`, startsOn: "2094-06-01", endsOn: "2094-08-01" } } }]);
  });

  it("can only be put back to going on by an Admin once it's over", async () => {
    const { id } = await cohort("closed", "2093-05-10");
    const reopen = (actor: string, endsOn: string) => saveCohort(db, { actorId: ids[actor]!, now, ...input({ id, startsOn: "", endsOn }) });
    expect(await reopen("manager", "2095-01-01")).toMatchObject(DENIED);
    expect(await reopen("manager", "")).toMatchObject(DENIED);
    expect(await reopen("manager", "2093-06-01")).toMatchObject({ ok: true });
    expect(await reopen("admin", "2095-01-01")).toMatchObject({ ok: true });
  });
});

describe("who is in a cohort", () => {
  it("is for whoever looks after cohorts. People come in without a track", async () => {
    const add = (actor: string, name: string) => setMember(db, { ...by(actor, "now"), userId: ids[name]!, member: true });
    for (const actor of ["web", "program", "ana"]) expect(await add(actor, "ana")).toMatchObject(DENIED);
    for (const name of ["ana", "ben", "alum", "mentor"]) expect(await add("manager", name)).toEqual({ ok: true });
    expect(await add("manager", "ana")).toMatchObject({ ok: false, status: 409 });
    expect(await add("manager", "pat")).toMatchObject({ ok: false, status: 409 });
    // Staff, and a TA, are for an Admin.
    for (const name of ["web", "ta"]) expect(await add("manager", name)).toMatchObject(DENIED);
    expect(await add("admin", "ta")).toEqual({ ok: true });
    const seen = await page("now", "manager");
    expect(seen.members.map(({ name, track, alum }) => [name.replace(` ${RUN}`, ""), track, alum])).toEqual([["alum", null, true], ["ana", null, false], ["ben", null, false], ["ta", null, false]]);
    expect(seen.others.map(({ role }) => role)).toEqual(["MENTOR"]);
    expect(names(seen.addable.people.filter(({ email }) => email.includes(RUN)))).toEqual(["cy", "dee"]);
    // Nothing but the place changed.
    expect(await accountRoles("alum")).toEqual(["ALUMNI"]);
    expect(await entries("cohort.member_added", ids.ana!)).toEqual([{ actorId: ids.manager, metadata: { cohortId: cohorts.now!.id, role: "FELLOW" } }]);
  });

  it("can be put right, but not for someone who has a class there", async () => {
    const remove = (actor: string, name: string) => setMember(db, { ...by(actor, "now"), userId: ids[name]!, member: false });
    expect(await remove("web", "alum")).toMatchObject(DENIED);
    expect(await remove("manager", "alum")).toEqual({ ok: true });
    expect(await remove("manager", "alum")).toMatchObject({ ok: false, status: 409 });
    expect(await remove("admin", "ta")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Friday") });
  });

  it("is hidden from the track staff who can't change it, apart from the people themselves", async () => {
    const seen = await page("now", "web");
    expect(seen.addable).toEqual({ people: [], partners: [] });
    expect(names(seen.members)).toEqual(["ana", "ben", "ta"]);
    expect(await loadCohort(db, await who("admin"), `nothing-${RUN}`, now)).toBeNull();
  });
});

describe("tracks", () => {
  const move = (actor: string, people: string[], from: TrackName | null, to: TrackName | null) => setTrack(db, { ...by(actor, "now"), userIds: people.map((name) => ids[name]!), from, to });
  const tracks = async () => Object.fromEntries((await page("now")).members.map(({ name, track }) => [name.replace(` ${RUN}`, ""), track]));

  it("are for the staff of that track, for several people at once", async () => {
    expect(await move("web", ["ana", "ben"], null, "WEB_DEV")).toEqual({ ok: true });
    expect(await tracks()).toEqual({ ana: "WEB_DEV", ben: "WEB_DEV", ta: null });
    expect(await entries("cohort.track_changed", ids.ben!)).toEqual([{ actorId: ids.web, metadata: { cohortId: cohorts.now!.id, from: null, to: "WEB_DEV" } }]);
    expect(await move("web", ["ana"], "WEB_DEV", "DATA_SCIENCE")).toMatchObject(DENIED);
    expect(await move("web", ["ta"], null, "DATA_SCIENCE")).toMatchObject(DENIED);
    for (const actor of ["manager", "admin", "program"]) expect(await move(actor, ["ta"], null, "WEB_DEV")).toMatchObject(DENIED);
    expect(await move("web", ["ben"], "WEB_DEV", null)).toEqual({ ok: true });
  });

  it("change for all of them or for none, when the page was out of date", async () => {
    // Ana has one already, and Cy isn't in this cohort.
    for (const people of [["ben", "ana"], ["ben", "cy"]]) expect(await move("web", people, null, "WEB_DEV")).toMatchObject({ ok: false, status: 409 });
    expect(await tracks()).toEqual({ ana: "WEB_DEV", ben: null, ta: null });
    expect((await listCohorts(db, now)).find(({ slug }) => slug === cohorts.now!.slug)).toMatchObject({ people: 3, tracks: { WEB_DEV: 1, DATA_SCIENCE: 0 }, noTrack: 2 });
  });
});

describe("EPL partners", () => {
  const set = (actor: string, name: string, partner: boolean) => setPartner(db, { ...by(actor, "now"), userId: ids[name]!, partner });

  it("are picked by whoever looks after cohorts, and an invitation can't", async () => {
    for (const actor of ["web", "program", "pat"]) expect(await set(actor, "pat", true)).toMatchObject(DENIED);
    expect(await set("manager", "mentor", true)).toMatchObject({ ok: false, status: 409 });
    expect(await set("manager", "pat", true)).toEqual({ ok: true });
    expect(names((await page("now")).partners)).toEqual(["pat"]);
    const values = { role: "EPL_PARTNER" as const, email: `new-partner-${RUN}@ctp-test.example`, githubLogin: "", cohortId: cohorts.now!.id, organizationId: "", expiresInDays: 5 };
    expect(await createInvitation(db, { actorId: ids.program!, values, now, findGitHub: async () => ({ ok: false, reason: "missing" }) })).toMatchObject({ ok: false, status: 400, message: expect.stringContaining("Cohorts page") });
  });

  it("stop being one with the role, and staff see how many keys stay on their account", async () => {
    const backend = `anthropic:c${RUN}`;
    await db.backendOwner.create({ data: { backend, userId: ids.pat! } });
    await db.backendKey.create({ data: { backend, routerId: `${RUN}-ana`, userId: ids.ana!, fellow: true } });
    expect((await page("now")).partners).toMatchObject([{ keys: 1 }]);
    expect(await changeRoles(db, { actorId: ids.admin!, userId: ids.pat!, from: ["EPL_PARTNER"], to: ["MENTOR"], source: "admin" })).toEqual({ ok: true });
    expect(await db.partnerCohort.count({ where: { userId: ids.pat! } })).toBe(0);
    expect(await entries("cohort.partner_removed", ids.pat!)).toEqual([{ actorId: ids.admin, metadata: { cohortId: cohorts.now!.id } }]);
    await db.backendKey.deleteMany({ where: { backend } });
  });
});

describe("finishing a cohort", () => {
  const finish = (actor: string, into: string, people: string[]) => finishCohort(db, { ...by(actor, into), userIds: people.map((name) => ids[name]!) });

  it("makes alumni of the ones staff picked, who keep their place, their track and their keys", async () => {
    await put("cy", "over", "DATA_SCIENCE");
    await put("dee", "over");
    await put("ana", "over");
    await put("ta", "over");
    await db.routerKey.create({ data: { routerId: `${RUN}-cy`, kind: "CODE", userId: ids.cy! } });
    const why = async (reader: string) => Object.fromEntries((await page("over", reader)).members.map(({ name, notFinishing }) => [name.replace(` ${RUN}`, ""), notFinishing]));
    // Ana is in the one that's going on. The TA is there too, and that comes first.
    expect(await why("manager")).toEqual({ ana: "other-cohort", cy: null, dee: null, ta: "other-cohort" });
    for (const actor of ["web", "program", "ana"]) expect(await finish(actor, "over", ["cy"])).toMatchObject(DENIED);
    expect(await finish("manager", "over", ["cy", "ana"])).toMatchObject({ ok: false, status: 409 });
    expect(await accountRoles("cy")).toEqual(["FELLOW"]);
    expect(await finish("manager", "over", ["cy"])).toEqual({ ok: true });
    expect([await accountRoles("cy"), await accountRoles("dee")]).toEqual([["ALUMNI"], ["FELLOW"]]);
    expect(await db.cohortMembership.findUnique({ where: { userId_cohortId: { userId: ids.cy!, cohortId: cohorts.over!.id } }, select: { role: true, track: true } })).toEqual({ role: "FELLOW", track: "DATA_SCIENCE" });
    expect(await db.routerKey.count({ where: { userId: ids.cy! } })).toBe(1);
    expect(await entries("user.roles_changed", ids.cy!)).toEqual([{ actorId: ids.manager, metadata: { from: ["FELLOW"], to: ["ALUMNI"], source: "cohort" } }]);
    expect(await why("manager")).toMatchObject({ cy: "alum" });
  });

  it("waits for the last day, and leaves accounts that are for an Admin", async () => {
    expect((await page("now")).canFinish).toBe(false);
    expect(await finish("manager", "now", ["ana"])).toMatchObject({ ok: false, status: 409 });
    await db.cohortMembership.deleteMany({ where: { userId: ids.ta!, cohortId: cohorts.now!.id } });
    expect((await page("over", "manager")).members.find(({ id }) => id === ids.ta)?.notFinishing).toBe("admins-only");
    expect(await finish("manager", "over", ["dee", "ta"])).toMatchObject(DENIED);
    expect(await finish("admin", "over", ["dee", "ta"])).toEqual({ ok: true });
  });
});
