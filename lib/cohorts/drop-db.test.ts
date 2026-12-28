// Dropping a fellow, against the local Postgres (DATABASE_URL) and a made-up router: what stops, what stays, and
// what comes back. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { listPeople } from "../admin/people";
import { createRouterKey } from "../ai/create-router-key";
import { linkKey, listKeyHolders } from "../ai/router-keys";
import { setKeyState } from "../ai/stop-router-key";
import type { CodeUse } from "../ai/code-use";
import { hasHelpUse } from "../ai/help-use";
import type { AuthInstance } from "../auth/create-auth";
import { loadSession, viewerOf } from "../auth/session";
import type { Db } from "../auth/store";
import { newAvatarKey } from "../avatars/keys";
import { readAvatar } from "../avatars/service";
import { memoryAvatarStore } from "../avatars/store";
import { createAdapter } from "../db";
import { canReadSubmission, fellowPlace, inProgram, loadHomeworkViewer, placeToTalk } from "../homework/access";
import { loadHomeworkFeed } from "../homework/feed";
import { loadAgentLogs } from "../homework/load-agent-logs";
import { loadHelpers } from "../homework/fellow";
import { loadSectionGrid } from "../homework/review";
import { saveSections, sectionsSchema } from "../homework/sections";
import { loadFlagged } from "../homework/share";
import { openProfile } from "../people/private-page";
import type { StaffRole } from "../permissions";
import { listDirectory } from "../profiles/service";
import { rolesOf, type Role } from "../roles";
import { dropFellow, undoDrop } from "./drop";
import { isHiddenByDrop, teachesOrHelpsNow } from "./dropped";
import { fellowsOfPartner } from "./partners";
import { finishCohort } from "./close";
import { listCohorts, loadCohort, setMember, setTrack } from "./service";
import { inSemester, twoSemesters, withTracks, nowTeaches } from "../dev-data/test-cohort";

// The session file reads the request with these. Here the request is made up.
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/navigation", () => ({ forbidden: vi.fn(), redirect: vi.fn() }));

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const ids: Record<string, string> = {};
const login = (name: string) => `drop-${name}-${RUN}`;
const now = new Date("2027-03-10T17:00:00Z");
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const pictures = memoryAvatarStore();
let cohortId = "";
let other = "";
let friday = { id: "", name: "", slug: "", cohortId: "", semesterId: "", track: "WEB_DEV" as const, mayAnswer: true };
let submissionId = "";

/** The keys as the router has them. Asking for one in `broken` gets no clear answer. */
const state = new Map<string, "active" | "paused" | "off">();
const broken = new Set<string>();
const fetcher = vi.fn<typeof fetch>(async (address, init) => {
  const id = String(address).split("/").at(-2)!;
  if (broken.has(id)) return new Response("{}", { status: 502 });
  if (state.get(id) === "off") return new Response("{}", { status: 409 });
  const asked = (JSON.parse(String(init?.body)) as { state: "active" | "paused" | "off" }).state;
  state.set(id, asked);
  return new Response(JSON.stringify({ id, state: asked }));
});
const readUse = async (): Promise<CodeUse> => ({ state: "ok", keys: [], models: [...state].map(([id, now]) => ({ id, name: id, ...(now === "active" ? {} : { state: now }) })) });
const who = (name: string, actor = "manager", into = cohortId) => ({ actorId: ids[actor]!, cohortId: into, userId: ids[name]!, now });
const drop = (name: string, actor?: string, into?: string) => dropFellow(db, { router, readUse }, who(name, actor, into), fetcher);
const undo = (name: string, actor?: string) => undoDrop(db, router, who(name, actor), fetcher);
const key = async (name: string, holder: string, is: "active" | "paused" | "off" = "active") => {
  state.set(`${name}-${RUN}`, is);
  await db.routerKey.create({ data: { routerId: `${name}-${RUN}`, kind: "MODELS", userId: ids[holder]! } });
};
const states = (...names: string[]) => names.map((name) => state.get(`${name}-${RUN}`));
const viewer = async (name: string) => loadHomeworkViewer(db, { id: ids[name]!, githubLogin: login(name) }, now);
const reader = async (name: string) => ({ id: ids[name]!, githubLogin: login(name), roles: rolesOf(await db.user.findUniqueOrThrow({ where: { id: ids[name]! } })), staffRoles: [] as StaffRole[], extraPermissions: [], dropped: await isHiddenByDrop(db, ids[name]!, now) });
const opens = async (name: string | null, whose: string) => {
  const { publicId } = await db.profile.findUniqueOrThrow({ where: { userId: ids[whose]! } });
  return (await openProfile(db, name ? await reader(name) : null, publicId)) !== null;
};
const inDirectory = async (name: string) => (await listDirectory(db, { userId: ids[name]!, ...(await reader(name)) }, { q: RUN }, now)).rows.map(({ user }) => user.name.replace(` ${RUN}`, ""));
/** What the request of someone signed in gets, with their row as Better Auth hands it over. */
const session = async (name: string) => {
  const user = await db.user.findUniqueOrThrow({ where: { id: ids[name]! } });
  const auth = { api: { getSession: async () => ({ session: { id: "made-up" }, user }) } } as unknown as AuthInstance;
  return (await loadSession(auth, db, new Headers({ cookie: "better-auth.session_token=made-up" })))!;
};
const PICTURE = newAvatarKey("image/png", randomUUID());
const seesPicture = async (name: string | null) => (await readAvatar(db, pictures, PICTURE, viewerOf(name ? await session(name) : null))) !== null;

beforeAll(async () => {
  const make = async (name: string, role: Role, staffRoles: StaffRole[] = [], extraRoles: Role[] = []) =>
    (ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${login(name)}@ctp-test.example`, githubLogin: login(name), role, extraRoles, emailVerified: true, profile: { create: { visibility: "PUBLIC" } }, ...(role === "STAFF" ? { staffAccess: { create: { staffRoles } } } : {}) } })).id);
  await make("admin", "STAFF", ["ADMIN"]);
  await make("manager", "STAFF", ["COHORT_MANAGER"]);
  await make("web", "STAFF", ["WEB_DEV"]);
  for (const name of ["ana", "bo", "helper", "moved"]) await make(name, "FELLOW");
  await db.user.update({ where: { id: ids.helper! }, data: nowTeaches("TA") });
  await make("both", "ALUMNI", [], ["FELLOW"]);
  await make("pat", "EPL_PARTNER");
  // Shared with members only, and with a picture.
  await make("quiet", "MENTOR");
  await db.profile.update({ where: { userId: ids.quiet! }, data: { visibility: "PLATFORM", avatarKey: PICTURE } });
  await pictures.put(PICTURE, new Uint8Array([1]), "image/png");
  const cohort = (name: string) => db.cohort.create({ data: { name: `${name} ${RUN}`, ...twoSemesters(`${name}-${RUN}`) } });
  [cohortId, other] = [(await cohort("drops")).id, (await cohort("others")).id];
  await db.partnerCohort.create({ data: { cohortId, userId: ids.pat! } });
  for (const name of ["ana", "bo", "helper", "moved", "both"]) await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(cohortId, { SPRING: "WEB_DEV" }) } });
  await saveSections(db, file());
  for (const name of ["ana", "bo", "helper", "ta"].filter((each) => ids[each])) await viewer(name);
  const section = await db.section.findFirstOrThrow({ where: { cohortId } });
  friday = { id: section.id, name: section.name, slug: section.slug, track: "WEB_DEV", mayAnswer: true, ...inSemester(cohortId) };
  const item = await db.homeworkItem.create({ data: { ...inSemester(cohortId), week: 1, position: 1, slug: "names", kind: "WRITING", sheetHeading: "names", versions: { create: { number: 1, title: "Names", prompt: "Say it", contentHash: "names", publishedAt: new Date("2027-02-01") } } }, include: { versions: true } });
  const open = await db.homeworkItem.create({ data: { ...inSemester(cohortId), week: 2, position: 1, slug: "open", kind: "WRITING", sheetHeading: "open", versions: { create: { number: 1, title: "Open", prompt: "Say it", contentHash: "open", publishedAt: new Date("2027-02-01") } } } });
  expect(open.id).toBeTruthy();
  submissionId = (await db.submission.create({ data: { userId: ids.ana!, itemId: item.id, versionId: item.versions[0]!.id, status: "SUBMITTED", submittedAt: new Date("2027-02-03"), body: "Mine", shareFlag: { create: { note: "Good", flaggedById: ids.helper! } } } })).id;
});
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetcher.mockClear();
  broken.clear();
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: Object.values(ids) } }, { targetId: { in: Object.values(ids) } }] } });
  await db.submission.deleteMany({ where: { item: { cohortId } } });
  await db.cohort.deleteMany({ where: { id: { in: [cohortId, other] } } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

function file(names = ["ana", "bo"]) {
  return sectionsSchema.parse({ cohort: `drops-${RUN}`, sections: [{ name: "Friday", slug: "friday", classes: [{ week: 1, startsAt: "2027-02-05T20:00:00Z" }], members: [...names.map((name) => ({ github: login(name), role: "FELLOW" })), { github: login("helper"), role: "TA" }] }] });
}

describe("who can drop a fellow", () => {
  it("is whoever looks after cohorts, and an Admin for a TA", async () => {
    for (const actor of ["web", "ana", "pat"]) expect(await drop("bo", actor)).toMatchObject({ ok: false, status: 403 });
    expect(await drop("helper")).toMatchObject({ ok: false, status: 403 });
    expect(await drop("bo", "manager", other)).toMatchObject({ ok: false, status: 404 });
    expect(await undo("bo")).toMatchObject({ ok: false, status: 409 });
  });
});

describe("the keys", () => {
  it("are paused first, and without a clear answer nobody is dropped", async () => {
    await key("one", "ana");
    await key("two", "ana");
    await key("held", "ana", "paused");
    await key("gone", "ana", "off");
    broken.add(`two-${RUN}`);
    expect(await drop("ana")).toMatchObject({ ok: false, status: 502, message: expect.stringContaining(`Paused already: key one-${RUN}`) });
    expect(await opens(null, "ana")).toBe(true);
    broken.clear();
    expect(await drop("ana")).toEqual({ ok: true, keys: 1, stillPaused: 0 });
    expect(states("one", "two", "held", "gone")).toEqual(["paused", "paused", "paused", "off"]);
    expect(await drop("ana")).toMatchObject({ ok: false, status: 409 });
    expect(await db.auditLog.findMany({ where: { targetId: ids.ana!, action: "cohort.dropped" }, select: { actorId: true, metadata: true } })).toEqual([{ actorId: ids.manager, metadata: { cohortId, keys: 1 } }]);
  });

  it("need the router to say which ones work", async () => {
    await key("bo", "bo");
    const asked = who("bo");
    expect(await dropFellow(db, { router, readUse: async () => ({ state: "unavailable" }) }, asked, fetcher)).toMatchObject({ ok: false, status: 503 });
    expect(await dropFellow(db, { router: null, readUse }, asked, fetcher)).toMatchObject({ ok: false, status: 503 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("can't be resumed, made or linked for someone who was dropped", async () => {
    expect(await setKeyState(db, router, { actorId: ids.admin!, routerId: `one-${RUN}`, state: "active" }, fetcher)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("dropped") });
    expect(await linkKey(db, { actorId: ids.admin!, routerId: `new-${RUN}`, kind: "MODELS", userId: ids.ana! })).toMatchObject({ ok: false, status: 409 });
    expect(await createRouterKey(db, router, { actorId: ids.admin!, userId: ids.ana!, models: ["code"], lastDay: null }, fetcher)).toMatchObject({ ok: false, status: 409 });
    expect(fetcher).not.toHaveBeenCalled();
    expect((await listKeyHolders(db, now)).find(({ id }) => id === ids.ana)?.as).toBeNull();
  });
});

describe("while someone is dropped", () => {
  it("only they and staff can open their profile, and nobody finds it", async () => {
    expect([await opens(null, "ana"), await opens("bo", "ana"), await opens("pat", "ana")]).toEqual([false, false, false]);
    expect([await opens("ana", "ana"), await opens("web", "ana")]).toEqual([true, true]);
    for (const name of ["bo", "ana", "admin"]) expect(await inDirectory(name)).not.toContain("ana");
    // What they picked is still there.
    expect((await db.profile.findUniqueOrThrow({ where: { userId: ids.ana! } })).visibility).toBe("PUBLIC");
  });

  it("they see of others what a visitor sees, and their own", async () => {
    expect([await opens("ana", "quiet"), await opens(null, "quiet"), await opens("bo", "quiet")]).toEqual([false, false, true]);
    expect([await opens("ana", "bo"), await opens("ana", "ana")]).toEqual([true, true]);
    expect([await inDirectory("ana"), await inDirectory("bo")].map((names) => names.includes("quiet"))).toEqual([false, true]);
    const { user } = await session("ana");
    expect([user.dropped, (await session("bo")).user.dropped, (await session("web")).user.dropped]).toEqual([true, false, false]);
    expect([await seesPicture("ana"), await seesPicture("bo"), await seesPicture(null)]).toEqual([false, true, false]);
  });

  it("they read what they turned in, and nothing else of homework is open", async () => {
    const mine = await viewer("ana");
    expect(fellowPlace(mine)).toBeNull();
    expect(await placeToTalk(db, mine, (await db.homeworkItem.findFirstOrThrow({ where: { cohortId } })).id)).toBeNull();
    expect(inProgram(["FELLOW"], mine)).toBe(false);
    const feed = await loadHomeworkFeed(db, mine, ids.ana!, now);
    expect(feed).toMatchObject({ dropped: true, todo: [], items: [{ title: "Names", href: `/homework/review/${submissionId}`, shared: null }] });
    expect(feed!.items).toHaveLength(1);
    expect(await loadAgentLogs(db, feed, ids.ana!, now)).toBeNull();
    expect(await hasHelpUse(db, await reader("ana"), ids.ana!, now)).toBe(false);
    expect(canReadSubmission(mine, { userId: ids.ana!, authorClosed: false, semesterId: inSemester(cohortId).semesterId, track: "WEB_DEV", sectionId: null, authorSections: [] })).toBe(true);
  });

  it("they aren't on the lists of the class, and their TA can still read their work", async () => {
    expect((await loadSectionGrid(db, friday, null, now)).rows.map(({ name }) => name)).toEqual([`bo ${RUN}`]);
    expect((await loadHelpers(db, inSemester(cohortId), ids.bo!)).map(({ name }) => name)).toEqual([]);
    expect(await loadFlagged(db, friday, null)).toEqual([]);
    expect(await fellowsOfPartner(db, ids.pat!, [ids.ana!, ids.bo!], now)).toEqual(new Set([ids.bo]));
    expect((await loadHomeworkFeed(db, await viewer("helper"), ids.ana!, now))?.items).toHaveLength(1);
  });

  it("a sections file changes nothing for them", async () => {
    const place = () => db.sectionMember.findMany({ where: { section: { cohortId }, githubLogin: login("ana") }, select: { role: true, userId: true } });
    const before = await place();
    expect(await saveSections(db, file(["bo"]))).toMatchObject({ ok: true, dropped: [] });
    expect(await place()).toEqual(before);
    expect(await saveSections(db, file(["ana", "bo"]))).toMatchObject({ ok: true, dropped: [login("ana")] });
    expect(await place()).toEqual(before);
  });

  it("staff see it, and nothing about their place changes by another way", async () => {
    const actor = { roles: ["STAFF" as const], staffRoles: ["COHORT_MANAGER" as const], extraPermissions: [] };
    const page = (await loadCohort(db, actor, `drops-${RUN}`, { shows: "members", now }))!;
    expect(page.members.find(({ id }) => id === ids.ana)).toMatchObject({ notFinishing: "dropped", dropped: { at: now, by: `manager ${RUN}` }, tracks: { FALL: null, SPRING: "WEB_DEV" } });
    expect((await listCohorts(db, now)).find(({ slug }) => slug === `drops-${RUN}`)).toMatchObject({ people: 4, tracks: { WEB_DEV: 4 } });
    expect((await listPeople(db, { q: login("ana") })).rows[0]?.cohorts).toEqual([`drops ${RUN} (dropped)`]);
    expect(await setMember(db, { actorId: ids.admin!, cohortId, userId: ids.ana!, as: "MEMBER", member: false, now })).toMatchObject({ ok: false, status: 409 });
    expect(await setTrack(db, { actorId: ids.web!, cohortId, term: "SPRING", userIds: [ids.ana!], from: "WEB_DEV", to: null })).toMatchObject({ ok: false, status: 409 });
    await db.cohort.update({ where: { id: cohortId }, data: { endsOn: new Date("2027-03-10") } });
    expect(await finishCohort(db, { router, readUse }, { actorId: ids.admin!, cohortId, userIds: [ids.ana!], keys: [], words: `close cohort drops ${RUN}`, now })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Something changed") });
    await db.cohort.update({ where: { id: cohortId }, data: { endsOn: null } });
  });
});

describe("what another role gives", () => {
  it("stays for an alum, except the keys, which came with being a fellow", async () => {
    await key("both", "both");
    expect(await drop("both")).toEqual({ ok: true, keys: 1, stillPaused: 0 });
    expect(await opens(null, "both")).toBe(true);
    expect(await inDirectory("bo")).toContain("both");
    expect([(await session("both")).user.dropped, await opens("both", "quiet")]).toEqual([false, true]);
  });

  it("stays for a TA, with the keys", async () => {
    await key("helper", "helper");
    expect((await loadCohort(db, (await reader("manager")), `drops-${RUN}`, { shows: "members", now }))!.members.filter(({ keepsKeys }) => keepsKeys).map(({ id }) => id)).toContain(ids.helper);
    expect(await drop("helper", "admin")).toEqual({ ok: true, keys: 0, stillPaused: 0, kept: 1 });
    expect(states("helper")).toEqual(["active"]);
    expect([await opens(null, "helper"), await opens("helper", "quiet")]).toEqual([true, true]);
    const mine = await viewer("helper");
    expect(mine.places.map(({ role, dropped }) => [role, dropped])).toEqual([["TA", undefined]]);
    expect(inProgram(["FELLOW"], mine)).toBe(true);
    expect([await teachesOrHelpsNow(db, ids.helper!, now), await teachesOrHelpsNow(db, ids.quiet!, now)]).toEqual([true, false]);
  });

  it("stays for a fellow of another cohort that's going on", async () => {
    await key("moved", "moved");
    await db.cohortMembership.create({ data: { userId: ids.moved!, cohortId: other, role: "FELLOW" } });
    expect(await drop("moved")).toEqual({ ok: true, keys: 0, stillPaused: 0, kept: 1 });
    expect([await opens(null, "moved"), await opens("moved", "quiet"), states("moved")[0]]).toEqual([true, true, "active"]);
    // Once that one is over too, the drop counts.
    await db.cohort.update({ where: { id: other }, data: { endsOn: new Date("2026-06-01") } });
    expect([await opens(null, "moved"), await opens("moved", "quiet")]).toEqual([false, false]);
  });
});

describe("undoing a drop", () => {
  it("brings everything back, and only the keys the drop paused", async () => {
    expect(await undo("ana", "web")).toMatchObject({ ok: false, status: 403 });
    broken.add(`two-${RUN}`);
    expect(await undo("ana")).toEqual({ ok: true, keys: 1, stillPaused: 1 });
    expect(states("one", "two", "held", "gone")).toEqual(["active", "paused", "paused", "off"]);
    expect([await opens(null, "ana"), (await inDirectory("bo")).includes("ana")]).toEqual([true, true]);
    expect([(await session("ana")).user.dropped, await opens("ana", "quiet"), (await inDirectory("ana")).includes("quiet"), await seesPicture("ana")]).toEqual([false, true, true, true]);
    expect(fellowPlace(await viewer("ana"))).toMatchObject({ sectionName: "Friday" });
    const feed = await loadHomeworkFeed(db, await viewer("ana"), ids.ana!, now);
    expect([feed?.todo.length, feed?.items[0]?.shared]).toEqual([1, { note: "Good" }]);
    // Staff can resume the other one now.
    broken.clear();
    expect(await setKeyState(db, router, { actorId: ids.admin!, routerId: `two-${RUN}`, state: "active" }, fetcher)).toEqual({ ok: true });
    expect(await db.routerKey.count({ where: { userId: ids.ana!, pausedByDrop: true } })).toBe(0);
  });

  it("leaves a key alone that staff paused again themselves", async () => {
    expect(await drop("bo")).toEqual({ ok: true, keys: 1, stillPaused: 0 });
    expect(await setKeyState(db, router, { actorId: ids.admin!, routerId: `bo-${RUN}`, state: "paused" }, fetcher)).toEqual({ ok: true });
    expect(await undo("bo")).toEqual({ ok: true, keys: 0, stillPaused: 0 });
    expect(states("bo")).toEqual(["paused"]);
  });
});
