// Cohorts against the local Postgres (DATABASE_URL): who can change what, what a change does and what it leaves
// alone. Fixtures have a per-run suffix and are removed in afterAll.

import { NO_EXTRAS } from "../invitations/extras";
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { changeRoles, loadWho } from "../admin/roles";
import { badgeRefusal } from "../admin/managers";
import { keyRefusal, OTHER_TRACK, useSeenOf } from "../admin/scope";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { createInvitation } from "../invitations/service";
import type { StaffRole, TrackName, Who } from "../permissions";
import { rolesOf, type Role } from "../roles";
import type { TermName } from "../semesters";
import type { CohortInput, PlaceName } from "./cohorts";
import { finishCohort } from "./close";
import { listCohorts, loadCohort, saveCohort, setMember, setPartner, setTrack, type CohortShows } from "./service";
import { inSemester, twoSemesters, withTracks, nowTeaches } from "../dev-data/test-cohort";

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
const cohort = async (name: string, endsOn: string | null = null) => (cohorts[name] = await db.cohort.create({ data: { name: `${name} ${RUN}`, ...twoSemesters(`${name}-${RUN}`, { FALL: "2093-09-01" }), endsOn: endsOn ? new Date(endsOn) : null }, select: { id: true, slug: true } }));
const put = (name: string, into: string, track: TrackName | null = null, role: Role = "FELLOW") => db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: cohorts[into]!.id, role, ...withTracks(cohorts[into]!.id, { FALL: track }) } });
const who = async (name: string): Promise<Who> => (await loadWho(db, ids[name]!))!;
const show = async (name: string, shows: CohortShows, reader = "admin") => (await loadCohort(db, await who(reader), cohorts[name]!.slug, { shows, now }))!;
/** The pages about its people as one. */
const page = async (name: string, reader = "admin") => {
  const [members, partners, others] = [await show(name, "members", reader), await show(name, "partners", reader), await show(name, "others", reader)];
  return { ...members, partners: partners.partners, others: others.others, addable: { people: members.addable.people, partners: partners.addable.partners, mentors: others.addable.mentors, staff: others.addable.staff } };
};
const names = (people: { name: string }[]) => people.map(({ name }) => name.replace(` ${RUN}`, ""));
const by = (actor: string, into: string) => ({ actorId: ids[actor]!, cohortId: cohorts[into]!.id, now });
const entries = (action: string, targetId: string) => db.auditLog.findMany({ where: { action, targetId }, select: { actorId: true, metadata: true } });
const accountRoles = async (name: string) => rolesOf(await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }));

beforeAll(async () => {
  await make("admin", "STAFF", ["ADMIN"]);
  await make("manager", "STAFF", ["COHORT_MANAGER"]);
  await make("web", "STAFF", ["WEB_DEV"]);
  await make("data", "STAFF", ["DATA_SCIENCE"]);
  await make("program", "STAFF", ["PROGRAM"]);
  for (const name of ["ana", "ben", "cy", "dee", "ta"]) await make(name, "FELLOW");
  await make("alum", "ALUMNI");
  await make("mentor", "MENTOR");
  await make("pat", "EPL_PARTNER");
  await cohort("now");
  await cohort("over", "2094-03-10");
  await cohort("old", "2093-05-10");
  const section = await db.section.create({ data: { ...inSemester(cohorts.now!.id), name: "Friday", slug: "friday" } });
  await db.user.update({ where: { id: ids.ta! }, data: nowTeaches("TA") });
  await db.sectionMember.create({ data: { sectionId: section.id, githubLogin: `cohort-ta-${RUN}`, userId: ids.ta!, role: "TA" } });
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.cohort.deleteMany({ where: { OR: [{ slug: { endsWith: RUN } }, { name: { endsWith: RUN } }] } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

describe("a cohort's name and days", () => {
  const input = (more: Partial<CohortInput> = {}): CohortInput => ({ id: null, name: `Typed ${RUN}`, fallStartsOn: "2094-09-01", fallEndsOn: "", springStartsOn: "", springEndsOn: "", ...more });

  it("are for whoever looks after cohorts, and are written down", async () => {
    for (const actor of ["web", "program", "ana"]) expect(await saveCohort(db, { actorId: ids[actor]!, ...input() })).toMatchObject(DENIED);
    const made = await saveCohort(db, { actorId: ids.manager!, ...input() });
    if (!made.ok) throw new Error(made.message);
    const again = await saveCohort(db, { actorId: ids.manager!, ...input() });
    expect(again.ok && again.slug).not.toBe(made.slug);
    const { id } = await db.cohort.findUniqueOrThrow({ where: { slug: made.slug } });
    expect(await saveCohort(db, { actorId: ids.manager!, ...input({ id, name: `Renamed ${RUN}`, springStartsOn: "2095-01-25", springEndsOn: "2095-05-14" }) })).toEqual({ ok: true, slug: made.slug });
    expect((await listCohorts(db, now)).find(({ slug }) => slug === made.slug)).toEqual({ slug: made.slug, name: `Renamed ${RUN}`, startsOn: "2094-09-01", endsOn: "2095-05-14", when: "coming", people: 0, term: "FALL", tracks: { WEB_DEV: 0, DATA_SCIENCE: 0 }, noTrack: 0, partners: 0 });
    const fall = { startsOn: "2094-09-01", endsOn: null };
    expect(await db.semester.findMany({ where: { cohortId: id }, orderBy: { term: "asc" }, select: { slug: true } })).toEqual([{ slug: `${made.slug}-fall` }, { slug: `${made.slug}-spring` }]);
    expect(await entries("cohort.changed", id)).toEqual([{ actorId: ids.manager, metadata: { cohortId: id, from: { name: `Typed ${RUN}`, fall, spring: { startsOn: null, endsOn: null } }, to: { name: `Renamed ${RUN}`, fall, spring: { startsOn: "2095-01-25", endsOn: "2095-05-14" } } } }]);
  });

  it("can only be put back to going on by an Admin once it's over", async () => {
    const { id } = await cohort("closed", "2093-05-10");
    const reopen = (actor: string, endsOn: string) => saveCohort(db, { actorId: ids[actor]!, now, ...input({ id, fallStartsOn: "", springEndsOn: endsOn }) });
    expect(await reopen("manager", "2095-01-01")).toMatchObject(DENIED);
    expect(await reopen("manager", "")).toMatchObject(DENIED);
    expect(await reopen("manager", "2093-06-01")).toMatchObject({ ok: true });
    expect(await reopen("admin", "2095-01-01")).toMatchObject({ ok: true });
  });

  it("can only go back to fall by an Admin once spring has started", async () => {
    const { id } = await cohort("spring", "2094-05-10");
    const start = (actor: string, springStartsOn: string) => saveCohort(db, { actorId: ids[actor]!, now, ...input({ id, fallStartsOn: "2093-09-01", springStartsOn, springEndsOn: "2094-12-10" }) });
    expect(await start("manager", "2094-01-25")).toMatchObject({ ok: true });
    for (const day of ["2094-11-01", ""]) expect(await start("manager", day)).toMatchObject(DENIED);
    expect(await start("manager", "2094-01-26")).toMatchObject({ ok: true });
    expect(await start("admin", "2094-11-01")).toMatchObject({ ok: true });
  });
});

describe("who is in a cohort", () => {
  it("is for whoever looks after cohorts. People come in without a track", async () => {
    const add = (actor: string, name: string, as: PlaceName = "MEMBER") => setMember(db, { ...by(actor, "now"), userId: ids[name]!, as, member: true });
    for (const actor of ["web", "program", "ana"]) expect(await add(actor, "ana")).toMatchObject(DENIED);
    for (const name of ["ana", "ben", "alum"]) expect(await add("manager", name)).toEqual({ ok: true });
    expect(await add("manager", "ana")).toMatchObject({ ok: false, status: 409 });
    expect(await add("manager", "pat")).toMatchObject({ ok: false, status: 409 });
    // A TA is for an Admin.
    expect(await add("manager", "ta")).toMatchObject(DENIED);
    expect(await add("admin", "ta")).toEqual({ ok: true });
    const seen = await page("now", "manager");
    expect(seen.members.map(({ name, tracks, alum }) => [name.replace(` ${RUN}`, ""), tracks.FALL, alum])).toEqual([["alum", null, true], ["ana", null, false], ["ben", null, false], ["ta", null, false]]);
    expect(names(seen.addable.people.filter(({ email }) => email.includes(RUN)))).toEqual(["cy", "dee"]);
    // Nothing but the place changed.
    expect(await accountRoles("alum")).toEqual(["ALUMNI"]);
    expect(await entries("cohort.member_added", ids.ana!)).toEqual([{ actorId: ids.manager, metadata: { cohortId: cohorts.now!.id, role: "FELLOW" } }]);
  });

  it("can be put right, but not for someone who has a class there", async () => {
    const remove = (actor: string, name: string) => setMember(db, { ...by(actor, "now"), userId: ids[name]!, as: "MEMBER", member: false });
    expect(await remove("web", "alum")).toMatchObject(DENIED);
    expect(await remove("manager", "alum")).toEqual({ ok: true });
    expect(await remove("manager", "alum")).toMatchObject({ ok: false, status: 409 });
    expect(await remove("admin", "ta")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Friday") });
  });

  it("has mentors, and staff that only an Admin adds or takes out", async () => {
    const set = (actor: string, name: string, as: PlaceName, member: boolean) => setMember(db, { ...by(actor, "now"), userId: ids[name]!, as, member });
    for (const actor of ["web", "program", "ana"]) expect(await set(actor, "mentor", "MENTOR", true)).toMatchObject(DENIED);
    // Only as something they are already. A place gives nobody a role.
    for (const [name, as] of [["mentor", "MEMBER"], ["mentor", "STAFF"], ["cy", "MENTOR"], ["pat", "MENTOR"]] as const) expect(await set("admin", name, as, true)).toMatchObject({ ok: false, status: 409 });
    const before = await who("web");
    expect(await set("manager", "mentor", "MENTOR", true)).toEqual({ ok: true });
    expect(await set("manager", "web", "STAFF", true)).toMatchObject(DENIED);
    expect(await set("admin", "web", "STAFF", true)).toEqual({ ok: true });
    const others = async (reader: string) => (await page("now", reader)).others.map(({ name, role, removable }) => [name.replace(` ${RUN}`, ""), role, removable]);
    expect(await others("manager")).toEqual([["mentor", "MENTOR", true], ["web", "STAFF", false]]);
    expect(await others("web")).toEqual([["mentor", "MENTOR", false], ["web", "STAFF", false]]);
    expect((await page("now", "manager")).addable.staff).toEqual([]);
    expect(names((await page("now")).addable.staff.filter(({ email }) => email.includes(RUN)))).toEqual(["admin", "data", "manager", "program"]);
    // Someone who's taken out as something they aren't in it is an old page.
    expect(await set("admin", "web", "MENTOR", false)).toMatchObject({ ok: false, status: 409 });
    expect(await set("manager", "web", "STAFF", false)).toMatchObject(DENIED);
    expect(await set("admin", "web", "STAFF", false)).toEqual({ ok: true });
    expect(await set("manager", "mentor", "MENTOR", false)).toEqual({ ok: true });
    expect([await who("web"), await accountRoles("mentor")]).toEqual([before, ["MENTOR"]]);
    expect(await entries("cohort.member_removed", ids.web!)).toEqual([{ actorId: ids.admin, metadata: { cohortId: cohorts.now!.id, role: "STAFF" } }]);
  });

  it("is loaded only for the page that shows it", async () => {
    const lists = async (shows: CohortShows) => {
      const { members, partners, others, addable } = await show("now", shows);
      return Object.entries({ ...addable, others, members, partners: [...partners, ...addable.partners] }).flatMap(([name, { length }]) => (length > 0 ? [name] : []));
    };
    const own = { members: ["members", "people"], partners: ["partners"], others: ["others", "mentors", "staff"] };
    for (const shows of ["members", "partners", "others"] as const) for (const name of await lists(shows)) expect(own[shows]).toContain(name);
    expect(await lists("members")).toContain("members");
  });

  it("is hidden from the track staff who can't change it, apart from the people themselves", async () => {
    const seen = await page("now", "web");
    expect(seen.addable).toEqual({ people: [], partners: [], mentors: [], staff: [] });
    expect(names(seen.members)).toEqual(["ana", "ben", "ta"]);
    expect(await loadCohort(db, await who("admin"), `nothing-${RUN}`, { shows: "members", now })).toBeNull();
  });
});

describe("tracks", () => {
  const move = (actor: string, people: string[], from: TrackName | null, to: TrackName | null, term: TermName = "FALL") => setTrack(db, { ...by(actor, "now"), term, userIds: people.map((name) => ids[name]!), from, to });
  const tracks = async (term: TermName = "FALL") => Object.fromEntries((await page("now")).members.map(({ name, tracks: theirs }) => [name.replace(` ${RUN}`, ""), theirs[term]]));

  it("are for the staff of that track, for several people at once", async () => {
    expect(await move("web", ["ana", "ben"], null, "WEB_DEV")).toEqual({ ok: true });
    expect(await tracks()).toEqual({ ana: "WEB_DEV", ben: "WEB_DEV", ta: null });
    expect(await entries("cohort.track_changed", ids.ben!)).toEqual([{ actorId: ids.web, metadata: { cohortId: cohorts.now!.id, term: "FALL", from: null, to: "WEB_DEV" } }]);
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

describe("a fellow who switches tracks", () => {
  const spring = new Date("2094-11-01T04:00:00Z");
  const dayBefore = new Date(spring.getTime() - 1);
  const move = (actor: string, from: TrackName | null, to: TrackName | null, term: TermName) => setTrack(db, { ...by(actor, "year"), term, userIds: [ids.ana!], from, to });
  const mayChangeBadges = async (actor: string, at: Date) => (await badgeRefusal(db, { ...(await who(actor)), teaches: [] }, ids.ana!, at)) === null;

  it("stays with the staff of the fall track until spring starts, however early the new one is set", async () => {
    await cohort("year");
    const { id } = cohorts.year!;
    await db.semester.update({ where: { cohortId_term: { cohortId: id, term: "SPRING" } }, data: { startsOn: new Date("2094-11-01") } });
    await db.cohortMembership.deleteMany({ where: { userId: ids.ana!, cohortId: cohorts.now!.id } });
    await db.cohortMembership.create({ data: { userId: ids.ana!, cohortId: id, role: "FELLOW", ...withTracks(id, { FALL: "DATA_SCIENCE" }) } });
    expect([await mayChangeBadges("web", dayBefore), await mayChangeBadges("data", dayBefore)]).toEqual([false, true]);

    expect(await move("web", null, "WEB_DEV", "SPRING")).toEqual({ ok: true });
    expect((await page("year")).members.map(({ tracks }) => tracks)).toEqual([{ FALL: "DATA_SCIENCE", SPRING: "WEB_DEV" }]);
    // The day before, and in the break. Then the day that spring starts in New York.
    for (const at of [now, dayBefore]) {
      expect([await mayChangeBadges("web", at), await mayChangeBadges("data", at)]).toEqual([false, true]);
      expect([await keyRefusal(db, await who("web"), ids.ana!, at), await keyRefusal(db, await who("data"), ids.ana!, at)]).toEqual([OTHER_TRACK, null]);
      expect([[...(await useSeenOf(db, await who("web"), [ids.ana!], at))], [...(await useSeenOf(db, await who("data"), [ids.ana!], at))]]).toEqual([[], [ids.ana]]);
    }
    expect([await keyRefusal(db, await who("web"), ids.ana!, spring), await keyRefusal(db, await who("data"), ids.ana!, spring)]).toEqual([null, OTHER_TRACK]);
    expect([await mayChangeBadges("web", spring), await mayChangeBadges("data", spring)]).toEqual([true, false]);
    expect(await entries("cohort.track_changed", ids.ana!)).toContainEqual({ actorId: ids.web, metadata: { cohortId: id, term: "SPRING", from: null, to: "WEB_DEV" } });
  });

  it("counts in the semester that's running", async () => {
    const seen = async (at: Date) => (await listCohorts(db, at)).find(({ slug }) => slug === cohorts.year!.slug);
    expect(await seen(dayBefore)).toMatchObject({ term: "FALL", tracks: { WEB_DEV: 0, DATA_SCIENCE: 1 } });
    expect(await seen(spring)).toMatchObject({ term: "SPRING", tracks: { WEB_DEV: 1, DATA_SCIENCE: 0 } });
  });

  it("is with the staff of either track without one for the semester that's running", async () => {
    const roles = await accountRoles("ana");
    expect(await move("web", "WEB_DEV", null, "SPRING")).toEqual({ ok: true });
    // Nobody copies the one from fall. Until spring, nothing about them changes.
    expect((await page("year")).members.map(({ tracks }) => tracks)).toEqual([{ FALL: "DATA_SCIENCE", SPRING: null }]);
    expect([await mayChangeBadges("web", dayBefore), await mayChangeBadges("data", dayBefore)]).toEqual([false, true]);
    expect([await mayChangeBadges("web", spring), await mayChangeBadges("data", spring)]).toEqual([true, true]);
    expect(await accountRoles("ana")).toEqual(roles);
    await db.cohortMembership.deleteMany({ where: { userId: ids.ana!, cohortId: cohorts.year!.id } });
    await put("ana", "now", "WEB_DEV");
  });
});

describe("EPL partners", () => {
  const set = (actor: string, name: string, partner: boolean) => setPartner(db, { ...by(actor, "now"), userId: ids[name]!, partner });

  it("are picked by whoever looks after cohorts, and an invitation can't", async () => {
    for (const actor of ["web", "program", "pat"]) expect(await set(actor, "pat", true)).toMatchObject(DENIED);
    expect(await set("manager", "mentor", true)).toMatchObject({ ok: false, status: 409 });
    expect(await set("manager", "pat", true)).toEqual({ ok: true });
    expect(names((await page("now")).partners)).toEqual(["pat"]);
    const values = { role: "EPL_PARTNER" as const, email: `new-partner-${RUN}@ctp-test.example`, githubLogin: "", cohortId: cohorts.now!.id, organizationId: "", expiresInDays: 5, ...NO_EXTRAS };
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
  const finish = (actor: string, into: string, people: string[]) => finishCohort(db, { router: null, readUse: async () => ({ state: "off" }) }, { ...by(actor, into), userIds: people.map((name) => ids[name]!), keys: [], words: `close cohort ${into} ${RUN}` });

  it("makes alumni of the ones staff picked, who keep their place and their track", async () => {
    await put("cy", "over", "DATA_SCIENCE");
    await put("dee", "over");
    await put("ana", "over");
    await put("ta", "over");
    const why = async (reader: string) => Object.fromEntries((await page("over", reader)).members.map(({ name, notFinishing }) => [name.replace(` ${RUN}`, ""), notFinishing]));
    // Ana is in the one that's going on. The TA is there too, and that comes first.
    expect(await why("manager")).toEqual({ ana: "other-cohort", cy: null, dee: null, ta: "other-cohort" });
    for (const actor of ["web", "program", "ana"]) expect(await finish(actor, "over", ["cy"])).toMatchObject(DENIED);
    expect(await finish("manager", "over", ["cy", "ana"])).toMatchObject({ ok: false, status: 409 });
    expect(await accountRoles("cy")).toEqual(["FELLOW"]);
    expect(await finish("manager", "over", ["cy"])).toEqual({ ok: true, keys: 0 });
    expect([await accountRoles("cy"), await accountRoles("dee")]).toEqual([["ALUMNI"], ["FELLOW"]]);
    expect(await db.cohortMembership.findUnique({ where: { userId_cohortId: { userId: ids.cy!, cohortId: cohorts.over!.id } }, select: { role: true, tracks: { select: { track: true } } } })).toEqual({ role: "FELLOW", tracks: [{ track: "DATA_SCIENCE" }] });
    expect(await entries("user.roles_changed", ids.cy!)).toEqual([{ actorId: ids.manager, metadata: { from: ["FELLOW"], to: ["ALUMNI"], source: "cohort" } }]);
    expect(await why("manager")).toMatchObject({ cy: "alum" });
  });

  it("waits for the last day, and leaves accounts that are for an Admin", async () => {
    expect((await page("now")).canFinish).toBe(false);
    expect(await finish("manager", "now", ["ana"])).toMatchObject({ ok: false, status: 409 });
    await db.cohortMembership.deleteMany({ where: { userId: ids.ta!, cohortId: cohorts.now!.id } });
    expect((await page("over", "manager")).members.find(({ id }) => id === ids.ta)?.notFinishing).toBe("admins-only");
    expect(await finish("manager", "over", ["dee", "ta"])).toMatchObject(DENIED);
    expect(await finish("admin", "over", ["dee", "ta"])).toEqual({ ok: true, keys: 0 });
  });
});
