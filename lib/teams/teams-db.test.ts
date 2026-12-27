// Teams and the keys they own, against the local Postgres (DATABASE_URL) and a made-up router. Fixtures have a per-run
// suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { newHolderRefusal, routerKeyRefusal } from "../admin/scope";
import { removeAccount } from "../admin/remove-account";
import type { CodeUse } from "../ai/code-use";
import { keysSeenBy } from "../ai/keys-seen";
import { linkKey, listKeyHolders } from "../ai/router-keys";
import { setKeyState } from "../ai/stop-router-key";
import type { Db } from "../auth/store";
import { endPartnerCohorts } from "../cohorts/partners";
import { dropFellow } from "../cohorts/drop";
import { loadCohort, setMember, setPartner } from "../cohorts/service";
import { createAdapter } from "../db";
import type { StaffRole, Who } from "../permissions";
import type { Role } from "../roles";
import { loadTeams, saveTeam, setTeamMember, teamRefusal, teamsOf, teamsOfPartner, teamsToPick } from "./service";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const now = new Date("2093-03-10T17:00:00Z");
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const [made, cohorts]: string[][] = [[], []];
let ids: Record<string, string> = {};
let [cohortId, slug, teamId] = ["", "", ""];

const state = new Map<string, "active" | "paused" | "off">();
const fetcher = vi.fn<typeof fetch>(async (address, init) => {
  const id = String(address).split("/").at(-2)!;
  const asked = (JSON.parse(String(init?.body)) as { state: "active" | "paused" | "off" }).state;
  state.set(id, asked);
  return new Response(JSON.stringify({ id, state: asked }));
});
const readUse = async (): Promise<CodeUse> => ({ state: "ok", keys: [], models: [...state].map(([id, is]) => ({ id, name: id, ...(is === "active" ? {} : { state: is }) })) });
const staff = (...staffRoles: StaffRole[]): Who => ({ roles: ["STAFF"], staffRoles, extraPermissions: [] });
const keyId = (name: string) => `${name}-${ids.ana!.slice(-6)}`;
const team = (more: object = {}, actor = "web") => saveTeam(db, { actorId: ids[actor]!, id: null, cohortId, term: "SPRING", track: "WEB_DEV", name: "Owls", sectionId: null, project: "A map", projectUrl: "", ...more });
const member = (name: string, on = true, actor = "web") => setTeamMember(db, { actorId: ids[actor]!, now, teamId, userId: ids[name]!, member: on });
const own = (name: string, holder: string, of: string | null = teamId, kind: "CODE" | "MODELS" = "MODELS") => linkKey(db, { actorId: ids.web!, routerId: keyId(name), kind, userId: ids[holder]!, teamId: of });
const log = async (start: string) => (await db.auditLog.findMany({ where: { actorId: { in: Object.values(ids) }, action: { startsWith: start } }, orderBy: { createdAt: "asc" }, select: { action: true, scopes: true } })).map(({ action, scopes }) => [action, [...scopes].sort()]);

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetcher.mockClear();
  state.clear();
  ids = {};
  const make = async (name: string, role: Role, staffRoles: StaffRole[] = []) => {
    const user = await db.user.create({ data: { name: `${name} ${RUN}`, email: `teams-${name}-${randomUUID()}@ctp-test.example`, role, emailVerified: true, ...(role === "STAFF" ? { staffAccess: { create: { staffRoles } } } : {}) } });
    made.push((ids[name] = user.id));
  };
  await make("admin", "STAFF", ["ADMIN"]);
  await make("manager", "STAFF", ["COHORT_MANAGER"]);
  await make("web", "STAFF", ["WEB_DEV"]);
  await make("data", "STAFF", ["DATA_SCIENCE"]);
  for (const name of ["ana", "ben", "dee"]) await make(name, "FELLOW");
  slug = `teams-${randomUUID()}`;
  ({ id: cohortId } = await db.cohort.create({ data: { name: `teams ${RUN}`, ...twoSemesters(slug) } }));
  cohorts.push(cohortId);
  for (const [name, track] of [["ana", "WEB_DEV"], ["ben", "WEB_DEV"], ["dee", "DATA_SCIENCE"]] as const) await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(cohortId, { SPRING: track, FALL: name === "dee" ? "WEB_DEV" : null }) } });
  expect(await team()).toEqual({ ok: true });
  teamId = (await db.team.findFirstOrThrow({ where: { cohortId }, select: { id: true } })).id;
  for (const name of ["code", "hosted", "own"]) state.set(keyId(name), "active");
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: made } }, { targetId: { in: made } }] } });
  await db.cohort.deleteMany({ where: { id: { in: cohorts } } });
  await db.user.deleteMany({ where: { id: { in: made } } });
  await prisma.$disconnect();
});

describe("a team", () => {
  it("is for the staff of its track to change", async () => {
    expect(await team({ name: "Foxes" }, "data")).toMatchObject({ ok: false, status: 403 });
    expect(await team({ name: "Foxes" }, "manager")).toMatchObject({ ok: false, status: 403 });
    expect(await member("ana", true, "data")).toMatchObject({ ok: false, status: 403 });
    expect(await team({ id: teamId, track: "DATA_SCIENCE" }, "data")).toMatchObject({ ok: false, status: 404 });
    expect(await teamsToPick(db, staff("DATA_SCIENCE"))).not.toContainEqual(expect.objectContaining({ id: teamId }));
    expect(await teamsToPick(db, staff("WEB_DEV"))).toContainEqual({ id: teamId, name: "Owls", cohort: `teams ${RUN}, Spring` });
    expect(await teamsToPick(db, staff("COHORT_MANAGER"))).toEqual([]);
  });

  it("has a name of its own, and a section of its cohort", async () => {
    expect(await team({ name: "OWLS" })).toMatchObject({ ok: false, status: 409 });
    expect(await team({ name: "Foxes", sectionId: "nothing" })).toMatchObject({ ok: false, status: 409 });
    expect(await team({ id: teamId, name: "Owls", project: "Another map", projectUrl: "https://owls.example" })).toEqual({ ok: true });
    expect(await db.team.findUnique({ where: { id: teamId }, select: { project: true, projectUrl: true } })).toEqual({ project: "Another map", projectUrl: "https://owls.example" });
    expect(await log("team.")).toEqual([["team.created", [`cohort:${cohortId}`, "cohorts", "track:WEB_DEV"].sort()], ["team.changed", [`cohort:${cohortId}`, "cohorts", "track:WEB_DEV"].sort()]]);
  });

  it("has a link to its code, which stays when a change doesn't mention it", async () => {
    const repo = async () => (await db.team.findUnique({ where: { id: teamId }, select: { repoUrl: true } }))!.repoUrl;
    expect(await team({ id: teamId, repoUrl: "https://github.com/example-owls/map" })).toEqual({ ok: true });
    expect(await team({ id: teamId, project: "Another map" })).toEqual({ ok: true });
    expect(await repo()).toBe("https://github.com/example-owls/map");
    expect(await team({ id: teamId, repoUrl: "" })).toEqual({ ok: true });
    expect(await repo()).toBeNull();
  });

  it("remembers who was on it, also when they come back", async () => {
    expect(await member("ana")).toEqual({ ok: true });
    expect(await member("ana")).toMatchObject({ ok: false, status: 409 });
    expect(await member("dee")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("in the team's track") });
    expect(await member("ana", false)).toEqual({ ok: true });
    expect(await member("ana", false)).toMatchObject({ ok: false, status: 409 });
    expect(await member("ana")).toEqual({ ok: true });
    const page = (await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!;
    expect(page.teams[0]!.members.map(({ id, is }) => [id, is])).toEqual([[ids.ana, null]]);
    expect(page.teams[0]!.before).toHaveLength(1);
    expect(page.people.WEB_DEV!.map(({ id }) => id)).toEqual([ids.ana, ids.ben]);
    // Others read it, without its keys.
    expect(await loadTeams(db, staff("DATA_SCIENCE"), slug, "SPRING")).toMatchObject({ mine: ["DATA_SCIENCE"], teams: [{ keys: null }] });
  });

  it("is on the dashboard of its fellows, without whoever was dropped", async () => {
    await member("ana");
    await member("ben");
    expect(await teamsOf(db, ids.ana!)).toMatchObject([{ name: "Owls", others: [`ben ${RUN}`] }]);
    expect(await teamsOf(db, ids.dee!)).toEqual([]);
    expect(await setMember(db, { actorId: ids.manager!, cohortId, userId: ids.ben!, as: "MEMBER", member: false })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Take them off the team first") });
    await dropFellow(db, { router, readUse }, { actorId: ids.manager!, cohortId, userId: ids.ben!, now }, fetcher);
    expect(await teamsOf(db, ids.ana!)).toMatchObject([{ others: [] }]);
    expect(await teamsOf(db, ids.ben!)).toEqual([]);
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.teams[0]!.members.map(({ is }) => is)).toEqual([null, "dropped"]);
  });
});

describe("a team's key", () => {
  it("is what staff say it is, until they say something else", async () => {
    expect(await own("hosted", "ana")).toEqual({ ok: true });
    // Another person, and nothing about the team.
    expect(await linkKey(db, { actorId: ids.web!, routerId: keyId("hosted"), kind: "MODELS", userId: ids.ben! })).toEqual({ ok: true });
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.teams[0]!.keys).toEqual([{ routerId: keyId("hosted"), person: `ben ${RUN}`, left: true }]);
    expect(await own("hosted", "ben", null)).toEqual({ ok: true });
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.teams[0]!.keys).toEqual([]);
    expect(await log("router_key.team")).toEqual([["router_key.team_set", ["track:WEB_DEV"]], ["router_key.team_set", ["track:WEB_DEV"]]]);
  });

  it("is never one for Claude Code, or of a team that isn't there", async () => {
    expect(await own("code", "ana", teamId, "CODE")).toMatchObject({ ok: false, status: 409 });
    await own("code", "ana", null, "CODE");
    expect(await own("code", "ana")).toMatchObject({ ok: false, status: 409 });
    expect(await own("own", "ana", "nothing")).toMatchObject({ ok: false, status: 404 });
    expect(await db.routerKey.count({ where: { teamId } })).toBe(0);
  });

  it("only goes to a team of the staff's own track", async () => {
    expect(await teamRefusal(db, staff("DATA_SCIENCE"), teamId)).toMatch(/track/);
    expect(await teamRefusal(db, staff("WEB_DEV"), teamId)).toBeNull();
  });

  it("stays with the staff of the track when its person is an alum", async () => {
    await own("hosted", "ana");
    await own("own", "ana", null);
    await db.user.update({ where: { id: ids.ana! }, data: { role: "ALUMNI" } });
    const [hosted, mine] = [keyId("hosted"), keyId("own")];
    expect(await routerKeyRefusal(db, staff("WEB_DEV"), hosted)).toBeNull();
    expect(await routerKeyRefusal(db, staff("WEB_DEV"), mine)).not.toBeNull();
    expect(await routerKeyRefusal(db, staff("DATA_SCIENCE"), hosted)).not.toBeNull();
    expect(await newHolderRefusal(db, staff("WEB_DEV"), { routerId: hosted, userId: ids.ana! })).toBeNull();
    expect(await newHolderRefusal(db, staff("WEB_DEV"), { routerId: hosted, userId: ids.admin! })).not.toBeNull();
    const seen = keysSeenBy(staff("WEB_DEV"), await listKeyHolders(db, now, staff("WEB_DEV")));
    expect([seen.sees(hosted), seen.sees(mine)]).toEqual([true, false]);
    expect(seen.people.find(({ id }) => id === ids.ana)).toMatchObject({ mine: false, keys: [hosted] });
  });

  it("stays on when its person is dropped, and staff can still pause and resume it", async () => {
    await own("hosted", "ana");
    await own("own", "ana", null);
    expect((await loadCohort(db, staff("COHORT_MANAGER"), slug, now))!.members.find(({ id }) => id === ids.ana)).toMatchObject({ keys: 1, teamKeys: ["Owls"] });
    expect(await dropFellow(db, { router, readUse }, { actorId: ids.manager!, cohortId, userId: ids.ana!, now }, fetcher)).toMatchObject({ ok: true, keys: 1 });
    expect([state.get(keyId("hosted")), state.get(keyId("own"))]).toEqual(["active", "paused"]);
    const set = (name: string, to: "active" | "paused") => setKeyState(db, router, { actorId: ids.web!, routerId: keyId(name), state: to }, fetcher);
    expect(await set("hosted", "paused")).toEqual({ ok: true });
    expect(await set("hosted", "active")).toEqual({ ok: true });
    expect(await set("own", "active")).toMatchObject({ ok: false, status: 409 });
  });

  it("stays on when its person's account is removed", async () => {
    await own("hosted", "ana");
    await own("own", "ana", null);
    await member("ana");
    expect(await removeAccount(db, { router, pictures: null, now }, { actorId: ids.admin!, userId: ids.ana! }, fetcher)).toMatchObject({ ok: true });
    expect([state.get(keyId("hosted")), state.get(keyId("own"))]).toEqual(["active", "off"]);
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.teams[0]).toMatchObject({ members: [], before: [{ to: now }], keys: [{ routerId: keyId("hosted"), left: true }] });
  });
});

describe("an EPL partner", () => {
  const later = new Date("2099-01-01T12:00:00Z");
  const partner = (name: string, on = true) => setPartner(db, { actorId: ids.manager!, cohortId, userId: ids[name]!, partner: on });
  const follow = (...names: string[]) => team({ id: teamId, partners: names.map((name) => ids[name]!) });
  const sees = async (name: string, at = now) => (await teamsOfPartner(db, ids[name]!, at)).map((one) => one.name);
  beforeEach(async () => {
    for (const name of ["tomas", "ivy"]) {
      const user = await db.user.create({ data: { name: `${name} ${RUN}`, email: `teams-${name}-${randomUUID()}@ctp-test.example`, role: "EPL_PARTNER", emailVerified: true } });
      made.push((ids[name] = user.id));
    }
    expect(await partner("tomas")).toEqual({ ok: true });
  });

  it("sees the name, the project and who's on it now, and nothing else", async () => {
    await member("ana");
    await member("ben");
    await member("ben", false);
    expect(await sees("tomas")).toEqual([]);
    expect(await follow("tomas")).toEqual({ ok: true });
    expect(await teamsOfPartner(db, ids.tomas!, now)).toEqual([{ name: "Owls", cohort: `teams ${RUN}, Spring`, project: "A map", projectUrl: null, repoUrl: null, members: [`ana ${RUN}`] }]);
    expect(await sees("ivy")).toEqual([]);
    expect(await teamsOf(db, ids.ana!, now)).toMatchObject([{ partners: [`tomas ${RUN}`] }]);
    expect(await db.backendOwner.count({ where: { userId: ids.tomas! } })).toBe(0);
  });

  it("has to work with the team's cohort, and the staff of its track link them", async () => {
    expect(await follow("ivy")).toMatchObject({ ok: false, status: 409 });
    expect(await team({ id: teamId, name: "Not saved", partners: [ids.tomas!, ids.ana!] })).toMatchObject({ ok: false, status: 409 });
    // All of the change is left out.
    expect(await db.team.findUnique({ where: { id: teamId }, select: { name: true, partners: true } })).toEqual({ name: "Owls", partners: [] });
    for (const actor of ["data", "manager"]) expect(await team({ id: teamId, partners: [ids.tomas!] }, actor)).toMatchObject({ ok: false, status: 403 });
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.partners.map(({ id }) => id)).toEqual([ids.tomas]);
    expect((await loadTeams(db, staff("COHORT_MANAGER"), slug, "SPRING"))!.partners).toEqual([]);
  });

  it("stays linked when a change says nothing about partners, and goes when it's taken off", async () => {
    await follow("tomas");
    await team({ id: teamId, project: "Another map" });
    expect(await sees("tomas")).toEqual(["Owls"]);
    await follow();
    expect(await sees("tomas")).toEqual([]);
    expect((await log("team.partner")).map(([action]) => action)).toEqual(["team.partner_added", "team.partner_removed"]);
  });

  it("sees it only while they work with the cohort, have the role and an open account, and it's going on", async () => {
    await follow("tomas");
    await member("ana");
    await db.cohort.update({ where: { id: cohortId }, data: { endsOn: new Date("2093-05-20") } });
    expect(await sees("tomas", later)).toEqual([]);
    expect(await teamsOf(db, ids.ana!, later)).toMatchObject([{ name: "Owls", partners: [] }]);
    for (const [off, on] of [[{ status: "SUSPENDED" }, { status: "ACTIVE" }], [{ role: "MENTOR" }, { role: "EPL_PARTNER" }]] as const) {
      await db.user.update({ where: { id: ids.tomas! }, data: off });
      expect(await sees("tomas")).toEqual([]);
      await db.user.update({ where: { id: ids.tomas! }, data: on });
    }
    expect(await sees("tomas")).toEqual(["Owls"]);
    await partner("tomas", false);
    expect((await log("team.partner")).map(([action]) => action)).toEqual(["team.partner_added", "team.partner_removed"]);
    // Working with the cohort again doesn't bring the team back.
    await partner("tomas");
    expect(await sees("tomas")).toEqual([]);
  });

  it("loses it with the role for good", async () => {
    await follow("tomas");
    await db.$transaction((tx) => endPartnerCohorts(tx, ids.admin!, [ids.tomas!]));
    expect(await db.teamPartner.count({ where: { teamId } })).toBe(0);
    expect((await log("team.partner")).map(([action]) => action)).toEqual(["team.partner_added", "team.partner_removed"]);
  });
});
