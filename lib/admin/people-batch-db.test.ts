// The filters of the People page and changing several people at once, against the local Postgres (DATABASE_URL) and a
// made-up router. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import { batchSchema, MOST_TEACHING } from "./batch-words";
import { giveBackend } from "../ai/batch-backend";
import type { Backends } from "../ai/backends";
import type { CodeUse } from "../ai/code-use";
import { readBackends } from "../ai/router-backends";
import type { Db } from "../auth/store";
import { inSemester, twoSemesters, withTracks } from "../dev-data/test-cohort";
import { isoDay } from "../going-on";
import type { Permission, StaffRole, TrackName, Who } from "../permissions";
import type { Role } from "../roles";
import { putInTrack, putOnTeam, setTeaching } from "./batch";
import { batchChoices } from "./batch-choices";
import { idsOf, listPeople } from "./people";
import { filtersFor, NONE, peopleHref, readPeopleFilters, type PeopleFilters } from "./people-filters";
import { filterChoices, peopleWhere } from "./people-search";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = createNodeClient(DATABASE_URL);
const db = prisma as unknown as Db;

const RUN = randomUUID().slice(0, 8);
const COHORT = `batch-${RUN}`;
const [CTP, ZED, PAT, LOST] = ["c", "z", "p", "l"].map((letter) => `anthropic:${letter}${RUN}`) as [string, string, string, string];
const day = (days: number) => isoDay(new Date(Date.now() + days * 86_400_000));
const ids: Record<string, string> = {};
let [teamId, sectionId] = ["", ""];
const names = (userIds: Iterable<string>) => [...userIds].map((id) => Object.keys(ids).find((name) => ids[name] === id) ?? id).sort();
const staff = (staffRoles: StaffRole[] = [], extraPermissions: Permission[] = []): Who => ({ roles: ["STAFF"], staffRoles, extraPermissions });
const ADMIN = staff(["ADMIN"]);
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const key = (name: string) => `${name}-${RUN}`;

/** The router's own list: which backend each key is on. */
let on: Record<string, string | null> = {};
let refuses = false;
const PLAIN = { name: null, unit: "usd", ready: true, uses: [], limit: null, owner_limit: null, holds: null, warn: 80, used: 0, runs_out: null, keys_total: 0, with_failover: null, checked: false, over: 0, near: false, only_with_failover: false };
const account = (id: string, partner: boolean) => ({ ...PLAIN, id, partner, keys: Object.keys(on).filter((one) => on[one] === id), failover: null, failover_max: null, failover_ready: false });
const answer = () => ({ backends: [account("anthropic:main", false), { ...account(CTP, false), name: "Second" }, { ...account(ZED, true), name: "Zed's" }, account(PAT, true), account(LOST, true), { ...PLAIN, id: "workers-ai" }], uses: { claude: "anthropic:main", claude_code: "anthropic:main", batch: "anthropic:main" } });
const fetcher = vi.fn<typeof fetch>(async (address, init) => {
  if (init?.method === "GET") return Response.json(answer());
  if (refuses) return Response.json({ error: { message: "made-up", code: "over_backend_limit" }, over: [{ backend: CTP, over: 5, keys_total: 65, limit: 60, with_failover: 60 }] }, { status: 409 });
  if (String(address).includes("check=1")) return Response.json({ ...answer(), check: true, warnings: [] });
  Object.assign(on, (JSON.parse(String(init?.body)) as { keys: Record<string, string | null> }).keys);
  return Response.json(answer());
});
const puts = () => fetcher.mock.calls.filter(([, init]) => init?.method === "PUT").map(([address, init]) => ({ check: String(address).includes("check=1"), body: JSON.parse(String(init?.body)) as unknown }));
const use: CodeUse = { state: "ok", keys: [], models: [] };
const backendsNow = (): Promise<Backends> => readBackends(router, fetcher);

const make = async (name: string, role: Role, more: object = {}) => {
  ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${name}-${RUN}@ctp-test.example`, role, emailVerified: true, ...more } })).id;
};
const access = (staffRoles: StaffRole[], extraPermissions: Permission[] = []) => ({ staffAccess: { create: { staffRoles, extraPermissions } } });

beforeAll(async () => {
  await db.cohort.create({ data: { name: COHORT, ...twoSemesters(COHORT, { FALL: day(-60), SPRING: day(60) }) } });
  await make("admin", "STAFF", access(["ADMIN"]));
  await make("data", "STAFF", access(["DATA_SCIENCE"]));
  await make("web", "STAFF", access(["WEB_DEV"]));
  await make("bills", "STAFF", access([], ["billing.view"]));
  await make("pat", "EPL_PARTNER");
  for (const name of ["ana", "ben", "cam", "dee", "eli"]) await make(name, "FELLOW");
  // Ana and Ben are data science now, Cam is only from spring on, Dee is web dev, and Eli was dropped.
  const places = { ana: { FALL: "DATA_SCIENCE" }, ben: { FALL: "DATA_SCIENCE" }, cam: { SPRING: "DATA_SCIENCE" }, dee: { FALL: "WEB_DEV" }, eli: { FALL: "DATA_SCIENCE" } } as const;
  for (const [name, tracks] of Object.entries(places)) await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId: COHORT, role: "FELLOW", droppedAt: name === "eli" ? new Date() : null, ...withTracks(COHORT, tracks) } });
  ({ id: sectionId } = await db.section.create({ data: { ...inSemester(COHORT, "FALL"), track: "DATA_SCIENCE", name: "Friday", slug: "friday", members: { create: [{ userId: ids.ana!, githubLogin: `ana-${RUN}`, role: "FELLOW" }] } } }));
  ({ id: teamId } = await db.team.create({ data: { ...inSemester(COHORT, "FALL"), track: "DATA_SCIENCE", name: "Owls", members: { create: [{ userId: ids.ana! }, { userId: ids.ben!, leftAt: new Date() }] } } }));
  for (const name of ["ana", "ben", "dee", "web"]) await db.routerKey.create({ data: { routerId: key(name), kind: "MODELS", userId: ids[name]! } });
  await db.routerKey.create({ data: { routerId: key("team"), kind: "MODELS", teamId, environment: "PRODUCTION" } });
  await db.backendOwner.createMany({ data: [{ backend: ZED, userId: ids.data!, kind: "STAFF" }, { backend: PAT, userId: ids.pat!, kind: "PARTNER" }] });
});
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetcher.mockClear();
  refuses = false;
  on = { [key("dee")]: CTP };
  use.models = ["ana", "ben", "dee", "web", "team"].map((name) => ({ id: key(name), name }));
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.backendKey.deleteMany({ where: { routerId: { endsWith: RUN } } });
  await db.backendKey.create({ data: { routerId: key("dee"), backend: CTP, userId: ids.dee!, fellow: true } });
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(ids) } } });
  await db.backendKey.deleteMany({ where: { routerId: { endsWith: RUN } } });
  await db.cohort.deleteMany({ where: { id: COHORT } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

const find = async (filters: Partial<PeopleFilters>, who = ADMIN, userId = ids.admin!) => names(await idsOf(db, await peopleWhere(db, { q: RUN, ...filters }, { who, userId, router: { use, backends: await backendsNow() } }), 100));

describe("the filters", () => {
  it("goes by the track of the semester that's running, and leaves out who was dropped", async () => {
    expect(await find({ track: "DATA_SCIENCE" })).toEqual(["ana", "ben"]);
    expect(await find({ track: "WEB_DEV" })).toEqual(["dee"]);
    expect(await find({ track: NONE })).toEqual(["cam"]);
  });

  it("goes by who is on a team now, by class and by cohort", async () => {
    expect(await find({ team: teamId })).toEqual(["ana"]);
    expect(await find({ team: NONE })).toEqual(["ben", "cam", "dee"]);
    expect(await find({ section: sectionId })).toEqual(["ana"]);
    expect(await find({ cohort: COHORT })).toEqual(["ana", "ben", "cam", "dee"]);
  });

  it("finds a permission that comes with a staff role, and one that was added", async () => {
    expect(await find({ staff: "DATA_SCIENCE" })).toEqual(["data"]);
    expect(await find({ can: "data_science.keys" })).toEqual(["data"]);
    expect(await find({ can: "billing.view" })).toEqual(["admin", "bills"]);
    expect(await find({ can: "router.accounts" })).toEqual(["admin"]);
  });

  it("only counts a key that isn't off, and only of people whose keys they handle", async () => {
    expect(await find({ key: "yes" })).toEqual(["ana", "ben", "dee", "web"]);
    use.models[0]!.state = "off";
    use.models[1]!.state = "paused";
    expect(await find({ key: "yes" })).toEqual(["ben", "dee", "web"]);
    expect(await find({ key: "no", role: "FELLOW" })).toEqual(["ana", "cam", "eli"]);
    expect(await find({ key: "yes" }, staff(["DATA_SCIENCE"]), ids.data!)).toEqual(["ben"]);
  });

  it("goes by the backend the router says, and finds nobody without its word", async () => {
    expect(await find({ backend: CTP })).toEqual(["dee"]);
    expect(await find({ backend: NONE })).toEqual(["ana", "ben", "web"]);
    expect(await find({ backend: CTP }, staff(["DATA_SCIENCE"]), ids.data!)).toEqual([]);
    expect(await find({ backend: NONE }, staff(["DATA_SCIENCE"]), ids.data!)).toEqual([]);
    for (const backend of [CTP, NONE]) expect(await idsOf(db, await peopleWhere(db, { q: RUN, backend }, { who: ADMIN, userId: ids.admin! }), 9)).toEqual([]);
  });

  it("combines them, and pages by them", async () => {
    expect(await find({ track: "DATA_SCIENCE", key: "yes", team: NONE })).toEqual(["ben"]);
    const list = await listPeople(db, { where: await peopleWhere(db, { q: RUN, track: "DATA_SCIENCE" }, { who: ADMIN, userId: ids.admin! }) });
    expect(list.total).toBe(2);
  });

  it("gives each on staff only the filters that go with their roles", async () => {
    expect([...filtersFor(ADMIN, false)]).toContain("backend");
    expect([...filtersFor(staff(["PROGRAM"]), false)]).toEqual(["role", "cohort", "staff", "can"]);
    expect([...filtersFor(staff(["PROGRAM"]), true)]).toContain("backend");
    const read = readPeopleFilters({ q: " ana ", track: "WEB_DEV", can: "made.up", role: ["FELLOW", "STAFF"], page: "3" }, filtersFor(staff(["PROGRAM"]), false));
    expect(read).toEqual({ q: "ana", role: "FELLOW" });
    expect(peopleHref(read, 2)).toBe("/admin/people?q=ana&role=FELLOW&page=2");
    const seen = await filterChoices(db, filtersFor(staff(["DATA_SCIENCE"]), true), { who: staff(["DATA_SCIENCE"]), userId: ids.data!, router: { backends: await backendsNow() } });
    expect(seen.backend).toEqual([{ value: ZED, label: "Zed's" }]);
    expect(seen.team).toContainEqual({ value: teamId, label: "Owls", group: `${COHORT}, Fall` });
  });
});

const give = (actor: string, who: Who, people: string[], backend: string | null, more: { check?: boolean; note?: string } = {}) => giveBackend(db, router, { actorId: ids[actor]!, who, userIds: people.map((name) => ids[name]!), backend, check: false, ...more }, async () => use, fetcher);
const skips = (result: Awaited<ReturnType<typeof give>>) => Object.fromEntries((result.people ?? []).map(({ id, skip }) => [names([id])[0], skip]));
const log = () => db.auditLog.findMany({ where: { actorId: { in: Object.values(ids) } }, orderBy: { createdAt: "asc" }, select: { action: true, targetId: true, note: true, metadata: true } });

describe("a model backend for several people", () => {
  it("says who would change without changing anything, then moves all of them in one go", async () => {
    const looked = await give("admin", ADMIN, ["ana", "ben", "cam", "dee"], CTP, { check: true });
    expect(looked).toMatchObject({ ok: true });
    expect(skips(looked)).toEqual({ ana: null, ben: null, cam: "They have no key of their own that works.", dee: "They're on it already." });
    expect(on).toEqual({ [key("dee")]: CTP });
    expect(await log()).toEqual([]);

    expect(await give("admin", ADMIN, ["ana", "ben"], CTP, { note: "A made-up reason" })).toMatchObject({ ok: true });
    expect(puts().filter(({ check }) => !check)).toEqual([{ check: false, body: { keys: { [key("ana")]: CTP, [key("ben")]: CTP } } }]);
    const entries = await log();
    const asked = await db.auditLog.findMany({ where: { actorId: ids.admin!, action: "router_backend.key_change_asked" }, select: { id: true, targetId: true, note: true } });
    expect(asked.map(({ targetId, note }) => [targetId, note]).sort()).toEqual([[key("ana"), "A made-up reason"], [key("ben"), "A made-up reason"]]);
    // Each answer goes with the question about the same key.
    for (const { id, targetId } of asked) expect(entries).toContainEqual({ action: "router_backend.key_changed", targetId, note: null, metadata: { routerId: targetId, backend: CTP, asked: id } });
    expect((await db.backendKey.findMany({ where: { backend: CTP, removedAt: null }, select: { userId: true } })).map(({ userId }) => names([userId!])[0]).sort()).toEqual(["ana", "ben", "dee"]);
  });

  it("moves nobody when they don't fit together", async () => {
    refuses = true;
    const looked = await give("admin", ADMIN, ["ana", "ben"], CTP, { check: true });
    expect(looked).toMatchObject({ ok: false, status: 409, over: [{ backend: CTP, over: 5 }] });
    expect(looked.people).toHaveLength(2);
    expect(await give("admin", ADMIN, ["ana", "ben"], CTP)).toMatchObject({ ok: false, status: 409 });
    expect((await log()).map(({ action }) => action).sort()).toEqual(["router_backend.key_change_asked", "router_backend.key_change_asked", "router_backend.key_change_refused", "router_backend.key_change_refused"]);
    expect(await db.backendKey.count({ where: { routerId: { endsWith: RUN } } })).toBe(1);
  });

  it("lets an Admin put keys on the backend of someone on staff, and only its owner take them off", async () => {
    expect(skips(await give("admin", ADMIN, ["ana", "dee"], ZED, { check: true }))).toEqual({ ana: null, dee: null });
    expect(await give("web", staff(["WEB_DEV"]), ["dee"], CTP)).toMatchObject({ ok: false, status: 403 });
    expect(await give("admin", ADMIN, ["ana"], LOST)).toMatchObject({ ok: false, status: 409 });
    expect(await give("admin", ADMIN, ["ana"], `anthropic:n${RUN}`)).toMatchObject({ ok: false, status: 403 });
    expect(puts().filter(({ check }) => !check)).toEqual([]);
    // Its owner adds the ones whose keys they handle, and doesn't read who else has one.
    const result = await give("data", staff(["DATA_SCIENCE"]), ["ana", "ben", "dee", "web"], ZED);
    expect(skips(result)).toEqual({ ana: null, ben: null, dee: "Only the staff of this fellow's track can do this.", web: "Your staff roles don't cover this." });
    expect(result.people!.find(({ id }) => id === ids.dee)!.now).toBeNull();
    expect(on).toEqual({ [key("dee")]: CTP, [key("ana")]: ZED, [key("ben")]: ZED });
    // And an Admin can't take them off it.
    expect(skips(await give("admin", ADMIN, ["ana", "dee"], null))).toEqual({ ana: "They're on a backend that only its owner can change.", dee: null });
    expect(on[key("ana")]).toBe(ZED);
  });

  it("gives a partner's backend only to fellows of their cohorts", async () => {
    expect(skips(await give("admin", ADMIN, ["ana"], PAT, { check: true }))).toEqual({ ana: "They aren't in a cohort of the EPL partner who owns it." });
    await db.partnerCohort.create({ data: { userId: ids.pat!, cohortId: COHORT } });
    expect(skips(await give("admin", ADMIN, ["ana"], PAT, { check: true }))).toEqual({ ana: null });
  });

  it("moves a paused key too, leaves one that's off, and never a team's", async () => {
    use.models[0]!.state = "paused";
    use.models[1]!.state = "off";
    expect(skips(await give("admin", ADMIN, ["ana", "ben"], CTP))).toEqual({ ana: null, ben: "They have no key of their own that works." });
    expect(on).toEqual({ [key("dee")]: CTP, [key("ana")]: CTP });
  });

  it("changes nothing when the router doesn't say how the keys are", async () => {
    expect(await giveBackend(db, router, { actorId: ids.admin!, who: ADMIN, userIds: [ids.ana!], backend: CTP, check: false }, async () => ({ state: "unavailable" }), fetcher)).toMatchObject({ ok: false, status: 503 });
    expect(await giveBackend(db, null, { actorId: ids.admin!, who: ADMIN, userIds: [ids.ana!], backend: CTP, check: false }, async () => use, fetcher)).toMatchObject({ ok: false, status: 503 });
    expect(puts()).toEqual([]);
  });
});

describe("saving again", () => {
  /** A client whose transactions fail once the record is written. */
  const noRecord = () => new Proxy(db, { get: (target, name) => (name === "$transaction" ? async (work: unknown, ...rest: unknown[]) => { if (String(work).includes("recordAll")) throw new Error("made-up"); return (target.$transaction as unknown as (...input: unknown[]) => unknown)(work, ...rest); } : (target as unknown as Record<string | symbol, unknown>)[name]) });
  const recorded = async () => (await db.backendKey.findMany({ where: { routerId: { endsWith: RUN, not: key("dee") }, removedAt: null }, orderBy: { routerId: "asc" }, select: { routerId: true, backend: true, fellow: true } })).map(({ routerId, backend, fellow }) => [routerId, backend, fellow]);
  const both = [[key("ana"), CTP, true], [key("ben"), CTP, true]];

  it("makes the record that failed the first time, and then there's nothing left to do", async () => {
    const first = await giveBackend(noRecord(), router, { actorId: ids.admin!, who: ADMIN, userIds: [ids.ana!, ids.ben!], backend: CTP, check: false }, async () => use, fetcher);
    expect(first).toMatchObject({ ok: false, status: 503 });
    expect([on[key("ana")], await recorded()]).toEqual([CTP, []]);
    expect(skips(await give("admin", ADMIN, ["ana", "ben"], CTP, { check: true }))).toEqual({ ana: null, ben: null });
    expect(await give("admin", ADMIN, ["ana", "ben"], CTP)).toMatchObject({ ok: true });
    expect(await recorded()).toEqual(both);
    expect(skips(await give("admin", ADMIN, ["ana", "ben"], CTP))).toEqual({ ana: "They're on it already.", ben: "They're on it already." });
  });

  it("makes it when the router moved them and its answer got lost", async () => {
    const lost: typeof fetch = async (address, init) => {
      const response = await fetcher(address, init);
      return init?.method === "PUT" ? Promise.reject(new Error("made-up")) : response;
    };
    expect(await giveBackend(db, router, { actorId: ids.admin!, who: ADMIN, userIds: [ids.ana!, ids.ben!], backend: CTP, check: false }, async () => use, lost)).toMatchObject({ ok: false });
    expect([on[key("ana")], await recorded()]).toEqual([CTP, []]);
    expect(await give("admin", ADMIN, ["ana", "ben"], CTP)).toMatchObject({ ok: true });
    expect(await recorded()).toEqual(both);
  });

  it("does it for the way back too, also for an owner who isn't an Admin", async () => {
    const data = staff(["DATA_SCIENCE"]);
    expect(await give("data", data, ["ana"], ZED)).toMatchObject({ ok: true });
    expect(await giveBackend(noRecord(), router, { actorId: ids.data!, who: data, userIds: [ids.ana!], backend: null, check: false }, async () => use, fetcher)).toMatchObject({ ok: false, status: 503 });
    expect([on[key("ana")], await recorded()]).toEqual([null, [[key("ana"), ZED, true]]]);
    expect(await give("data", data, ["ana"], null)).toMatchObject({ ok: true });
    expect(await recorded()).toEqual([]);
  });

  it("records every key of theirs that isn't off, by what the router says", async () => {
    const [past, off] = [key("past"), key("gone")];
    await db.routerKey.createMany({ data: [past, off].map((routerId) => ({ routerId, kind: "MODELS" as const, userId: ids.ana! })) });
    use.models.push({ id: past, name: "past", expires: "2020-01-01T00:00:00Z" }, { id: off, name: "gone", state: "off" });
    on[past] = CTP;
    try {
      expect(await give("admin", ADMIN, ["ana"], CTP)).toMatchObject({ ok: true });
      expect(puts().at(-1)!.body).toEqual({ keys: { [key("ana")]: CTP } });
      expect((await recorded()).map(([id]) => id)).toEqual([key("ana"), past]);
    } finally {
      await db.routerKey.deleteMany({ where: { routerId: { in: [past, off] } } });
    }
  });
});

describe("a track or a team for several people", () => {
  const WHO = { admin: ADMIN, data: staff(["DATA_SCIENCE"]), web: staff(["WEB_DEV"]) };
  const track = (actor: keyof typeof WHO, people: string[], check: boolean) => putInTrack(db, { actorId: ids[actor]!, who: WHO[actor], userIds: people.map((name) => ids[name]!), term: "SPRING", track: "DATA_SCIENCE", check, note: "A made-up reason" });
  const springTracks = async () => names((await db.semesterTrack.findMany({ where: { semesterId: inSemester(COHORT).semesterId, track: "DATA_SCIENCE" }, select: { membership: { select: { userId: true } } } })).map(({ membership }) => membership.userId));

  it("looks first with the same rules, and that changes nothing", async () => {
    const looked = await track("data", ["ana", "cam", "eli", "web"], true);
    expect(skips(looked)).toEqual({ ana: null, cam: "They're in it already.", eli: "They aren't a fellow in a cohort that's going on.", web: "They aren't a fellow in a cohort that's going on." });
    expect([await springTracks(), await log()]).toEqual([["cam"], []]);
    // An Admin without the track's own role can't, and nobody reads who's in a track that isn't theirs.
    for (const actor of ["admin", "web"] as const) for (const check of [true, false]) {
      const refused = await track(actor, ["ana", "cam"], check);
      expect(refused).toMatchObject({ ok: false, status: 403 });
      expect(refused.people).toBeUndefined();
    }
    // Dee is in web dev this fall.
    const fromOther = await putInTrack(db, { actorId: ids.data!, who: WHO.data, userIds: [ids.dee!], term: "FALL", track: "DATA_SCIENCE", check: true });
    expect(fromOther.people).toEqual([{ id: ids.dee, name: `dee ${RUN}`, now: null, skip: "Only the staff of this fellow's track can do this." }]);
    expect(await springTracks()).toEqual(["cam"]);
  });

  it("saves the ones who can change, with an entry and the note for each", async () => {
    expect(skips(await track("data", ["ana", "ben", "cam"], false))).toEqual({ ana: null, ben: null, cam: "They're in it already." });
    expect(await springTracks()).toEqual(["ana", "ben", "cam"]);
    expect((await log()).map(({ action, note }) => [action, note])).toEqual([["cohort.track_changed", "A made-up reason"], ["cohort.track_changed", "A made-up reason"]]);
  });

  it("puts only fellows of the team's track on it", async () => {
    const team = (check: boolean, actor = "data") => putOnTeam(db, { actorId: ids[actor]!, userIds: ["ana", "ben", "dee"].map((name) => ids[name]!), teamId, check });
    const expected = { ana: "They're on it already.", ben: null, dee: "Only a fellow of this cohort who's in the team's track that semester can be on it." };
    expect(skips(await team(true))).toEqual(expected);
    expect(await find({ team: teamId })).toEqual(["ana"]);
    for (const check of [true, false]) expect(await team(check, "web")).toMatchObject({ ok: false, status: 403 });
    expect(skips(await team(false))).toEqual(expected);
    expect(await find({ team: teamId })).toEqual(["ana", "ben"]);
    expect(await putOnTeam(db, { actorId: ids.data!, userIds: Array.from({ length: 21 }, (_, index) => `p${index}`), teamId, check: true })).toMatchObject({ ok: false, status: 422 });
  });
});

describe("what several people teach", () => {
  const managers = staff(["WEB_DEV"], ["web_dev.staff"]);
  const teach = (people: string[], check: boolean, { who = managers, add = true, track = "WEB_DEV" }: { who?: Who; add?: boolean; track?: TrackName } = {}) => setTeaching(db, { actorId: ids.web!, who, userIds: people.map((name) => ids[name]!), role: "TA", track, add, check });
  const tas = async () => names((await db.teachingTracks.findMany({ where: { userId: { in: Object.values(ids) }, ta: { has: "WEB_DEV" } }, select: { userId: true } })).map(({ userId }) => userId));
  beforeAll(async () => {
    await db.staffAccess.update({ where: { userId: ids.web! }, data: { extraPermissions: ["web_dev.staff"] } });
  });

  it("looks first, then makes each one a TA the way the page for one person does", async () => {
    const people = ["ana", "ben", "web"];
    const looked = await teach(people, true);
    expect(skips(looked)).toEqual({ ana: null, ben: null, web: expect.stringMatching(/someone else/i) });
    expect(looked.people!.find(({ id }) => id === ids.ana)!.now).toBe("Nothing");
    expect([await tas(), await log()]).toEqual([[], []]);
    expect(skips(await teach(people, false))).toEqual(skips(looked));
    expect(await tas()).toEqual(["ana", "ben"]);
    expect((await log()).filter(({ action }) => action === "user.teaching_changed").map(({ targetId, metadata }) => [names([targetId!])[0], metadata]).sort()).toEqual(["ana", "ben"].map((name) => [name, { from: [], to: ["TA.WEB_DEV"] }]));

    expect(skips(await teach(["ana", "ben", "cam"], false, { add: false }))).toEqual({ ana: null, ben: null, cam: "They don't have it." });
    expect(await tas()).toEqual([]);
  });

  it("refuses the track of someone else, and too many", async () => {
    for (const check of [true, false]) {
      expect(await teach(["ana"], check, { track: "DATA_SCIENCE" })).toMatchObject({ ok: false, status: 403 });
      // What the page thinks they may do isn't enough: the change itself looks again.
      expect(skips(await teach(["ana"], check, { track: "DATA_SCIENCE", who: ADMIN }))).toEqual({ ana: "Only the people who manage data science staff can do this." });
      expect(await teach(["ana"], check, { who: staff(["PROGRAM"]) })).toMatchObject({ ok: false, status: 403 });
    }
    expect(await setTeaching(db, { actorId: ids.web!, who: managers, userIds: Array.from({ length: MOST_TEACHING + 1 }, (_, index) => `p${index}`), role: "TA", track: "WEB_DEV", add: true, check: true })).toMatchObject({ ok: false, status: 422 });
    expect(await tas()).toEqual([]);
  });
});

describe("what they can pick", () => {
  it("shows an Admin why a backend can't be picked, and the staff of a track only what's theirs", async () => {
    const all = await batchChoices(db, { who: ADMIN, userId: ids.admin!, backends: await backendsNow() });
    const why = Object.fromEntries(all.backends!.map((one) => [one.id, one.why]));
    expect(why).toMatchObject({ [CTP]: null, [PAT]: null, [LOST]: "It needs an owner first.", [ZED]: null });
    expect([all.tracks, all.teams]).toEqual([[], []]);
    const data = await batchChoices(db, { who: staff(["DATA_SCIENCE"]), userId: ids.data!, backends: await backendsNow() });
    expect(data.backends).toEqual([{ id: ZED, name: "Zed's", why: null }]);
    expect(data.tracks).toEqual(["DATA_SCIENCE"]);
    expect([all.teaching, data.teaching]).toEqual([["WEB_DEV", "DATA_SCIENCE"], []]);
    expect(data.teams).toContainEqual({ id: teamId, name: "Owls", semester: `${COHORT}, Fall` });
    expect((await batchChoices(db, { who: staff(["PROGRAM"]), userId: ids.bills!, backends: null })).backends).toBeNull();
  });

  it("takes only what the page sends", () => {
    const people = { ids: ["a"] };
    for (const good of [{ what: "backend", people, backend: null }, { what: "backend", people: { filters: { q: "", track: "DATA_SCIENCE" } }, backend: "anthropic:abc", note: "" }, { what: "team", people, teamId: "t" }]) expect(batchSchema.safeParse(good).success).toBe(true);
    for (const bad of [{ what: "backend", people, backend: "workers-ai" }, { what: "backend", people: { ids: [] }, backend: null }, { what: "track", people, term: "FALL", track: null }, { what: "staff", people }, { what: "team", people: { filters: { q: "", made: "up" } }, teamId: "t" }, { what: "team", people, teamId: "t", note: "x" }]) expect(batchSchema.safeParse(bad).success).toBe(false);
  });
});
