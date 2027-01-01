// Teams and the keys they own, against the local Postgres (DATABASE_URL) and a made-up router. Fixtures have a per-run
// suffix and are removed in afterAll.

import type { Manager } from "../admin/managers";
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import { routerKeyRefusal } from "../admin/scope";
import { removeAccount } from "../admin/remove-account";
import type { Backends } from "../ai/backends";
import type { CodeUse } from "../ai/code-use";
import { endOwners } from "../ai/owner-rows";
import { keysSeenBy } from "../ai/keys-seen";
import { TEAM_WITHOUT_PROJECT, type KeyEnvironment } from "../ai/key-owner";
import { createRouterKey } from "../ai/create-router-key";
import { linkKey, linkKeySchema, listKeyHolders } from "../ai/router-keys";
import { setKeyState } from "../ai/stop-router-key";
import { endPartnerCohorts } from "../cohorts/partners";
import { dropFellow } from "../cohorts/drop";
import { loadCohort, setMember, setPartner } from "../cohorts/service";
import type { StaffRole, Who } from "../permissions";
import type { Role } from "../roles";
import { loadTeams, publicProject, saveTeam, setTeamMember, teamRefusal, teamsOf, teamsOfPartner } from "./service";
import { twoSemesters, withTracks } from "../dev-data/test-cohort";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = createNodeClient(url);
const db = prisma;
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
const noBackends = async (): Promise<Backends> => ({ state: "off" });
const readUse = async (): Promise<CodeUse> => ({ state: "ok", keys: [], models: [...state].map(([id, is]) => ({ id, name: id, ...(is === "active" ? {} : { state: is }) })) });
const staff = (...staffRoles: StaffRole[]): Manager => ({ roles: ["STAFF"], staffRoles, extraPermissions: [], teaches: [] });
const keyId = (name: string) => `${name}-${ids.ana!.slice(-6)}`;
const team = (more: object = {}, actor = "web") => saveTeam(db, { actorId: ids[actor]!, id: null, cohortId, term: "SPRING", track: "WEB_DEV", name: "Owls", sectionId: null, project: "A map", projectUrl: "", ...more });
const member = (name: string, on = true, actor = "web") => setTeamMember(db, { actorId: ids[actor]!, now, teamId, userId: ids[name]!, member: on });
/** Someone who's signed in and looks. */
const as = (name: string, role: Role = "FELLOW") => ({ userId: ids[name]!, roles: [role], dropped: false });
/** Someone in a list whose profile isn't open, or isn't there. */
const nameOnly = (name: string) => ({ name: `${name} ${RUN}`, profile: null, image: null });
const own = (name: string, holder: string, kind: "CODE" | "MODELS" = "MODELS") => linkKey(db, { actorId: ids.web!, routerId: keyId(name), kind, userId: ids[holder]! });
const give = (name: string, environment: KeyEnvironment = "PRODUCTION", id = teamId, kind: "CODE" | "MODELS" = "MODELS") => linkKey(db, { actorId: ids.web!, routerId: keyId(name), kind, userId: null, team: { id, environment } });
const keysOfTeam = async (who = staff("WEB_DEV")) => (await loadTeams(db, who, slug, "SPRING"))!.teams[0]!.keys;
const holders = (who: Who) => listKeyHolders(db, now, who);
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

describe("the public page of a project", () => {
  const open = (name: string, visibility: "PUBLIC" | "PLATFORM" | "PRIVATE" = "PUBLIC") => db.profile.upsert({ where: { userId: ids[name]! }, update: { visibility }, create: { userId: ids[name]!, visibility } });
  const page = () => publicProject(db, teamId, now);
  const people = async () => (await page())!.people.map(({ name }) => name);

  it("has the team, the project, and the people with a public profile", async () => {
    await team({ id: teamId, projectUrl: "https://owls.example", repoUrl: "https://github.com/example-owls/map" });
    for (const name of ["ana", "ben"]) await member(name);
    const { publicId } = await open("ana");
    await open("ben", "PLATFORM");
    expect(await page()).toEqual({ name: "Owls", project: "A map", projectUrl: "https://owls.example", repoUrl: "https://github.com/example-owls/map", people: [{ name: `ana ${RUN}`, profile: `/people/${publicId}`, image: null }] });
    await open("ben", "PRIVATE");
    expect(await people()).toEqual([`ana ${RUN}`]);
    await open("ana", "PRIVATE");
    expect(await people()).toEqual([]);
  });

  it("leaves out whoever left the team, was dropped, or has no account in use", async () => {
    for (const name of ["ana", "ben"]) { await member(name); await open(name); }
    expect(await people()).toHaveLength(2);
    await member("ben", false);
    expect(await people()).toEqual([`ana ${RUN}`]);
    await db.user.update({ where: { id: ids.ana! }, data: { status: "CLOSED" } });
    expect(await people()).toEqual([]);
    await db.user.update({ where: { id: ids.ana! }, data: { status: "ACTIVE" } });
    await db.cohortMembership.updateMany({ where: { userId: ids.ana!, cohortId }, data: { droppedAt: now } });
    expect(await people()).toEqual([]);
    // Also when they have another role, which keeps their profile open.
    await db.user.update({ where: { id: ids.ana! }, data: { role: "ALUMNI" } });
    expect(await people()).toEqual([]);
  });

  it("isn't there for a team without a project, or no team", async () => {
    await team({ id: teamId, project: "" });
    expect(await page()).toBeNull();
    expect(await publicProject(db, "nothing", now)).toBeNull();
  });
});

describe("a team", () => {
  it("is for the staff of its track to change", async () => {
    expect(await team({ name: "Foxes" }, "data")).toMatchObject({ ok: false, status: 403 });
    expect(await team({ name: "Foxes" }, "manager")).toMatchObject({ ok: false, status: 403 });
    expect(await member("ana", true, "data")).toMatchObject({ ok: false, status: 403 });
    expect(await team({ id: teamId, track: "DATA_SCIENCE" }, "data")).toMatchObject({ ok: false, status: 404 });
    expect(await holders(staff("WEB_DEV"))).toContainEqual({ id: teamId, name: "Owls", handle: `teams ${RUN}, Spring`, as: "Team", mine: true, may: ["generate", "summarize"], keys: [], environments: {} });
    for (const who of [staff("DATA_SCIENCE"), staff("COHORT_MANAGER")]) expect(await holders(who)).not.toContainEqual(expect.objectContaining({ id: teamId }));
  });

  it("has a name of its own, and a section of its cohort", async () => {
    expect(await team({ name: "OWLS" })).toMatchObject({ ok: false, status: 409 });
    expect(await team({ name: "Foxes", sectionId: "nothing" })).toMatchObject({ ok: false, status: 409 });
    expect(await team({ id: teamId, name: "Owls", project: "Another map", projectUrl: "https://owls.example" })).toEqual({ ok: true });
    expect(await db.team.findUnique({ where: { id: teamId }, select: { project: true, projectUrl: true } })).toEqual({ project: "Another map", projectUrl: "https://owls.example" });
    expect(await log("team.")).toEqual([["team.created", [`cohort:${cohortId}`, "cohorts", "track:WEB_DEV"].sort()], ["team.changed", [`cohort:${cohortId}`, "cohorts", "track:WEB_DEV"].sort()]]);
  });

  it("can be without a project, and then nothing about one stays", async () => {
    const saved = () => db.team.findMany({ where: { cohortId }, orderBy: { createdAt: "asc" }, select: { name: true, noProject: true, project: true, projectUrl: true, repoUrl: true, repoLabels: true } });
    const nothing = { noProject: true, project: "", projectUrl: null, repoUrl: null, repoLabels: [] };
    await team({ id: teamId, projectUrl: "https://owls.example", repoUrl: "https://github.com/example-owls/map", repoLabels: ["map"] });
    expect(await team({ id: teamId, name: "", noProject: true })).toEqual({ ok: true });
    expect(await team({ name: "", noProject: true, project: "Still a map", repoUrl: "https://github.com/example-owls/map" })).toEqual({ ok: true });
    expect(await saved()).toEqual([{ name: "Unassigned", ...nothing }, { name: "Unassigned 2", ...nothing }]);
    expect(await publicProject(db, teamId, now)).toBeNull();
    // A new name doesn't change what it is, and saving without a name keeps the one it would get.
    expect(await team({ id: teamId, name: "Interview prep" })).toEqual({ ok: true });
    expect((await saved())[0]).toEqual({ name: "Interview prep", ...nothing });
    expect(await team({ id: teamId, name: "Owls", noProject: false })).toEqual({ ok: true });
    expect((await saved())[0]).toMatchObject({ name: "Owls", noProject: false, project: "A map" });
  });

  it("has a link to its code, which stays when a change doesn't mention it", async () => {
    const repo = async () => (await db.team.findUnique({ where: { id: teamId }, select: { repoUrl: true } }))!.repoUrl;
    expect(await team({ id: teamId, repoUrl: "https://github.com/example-owls/map" })).toEqual({ ok: true });
    expect(await team({ id: teamId, project: "Another map" })).toEqual({ ok: true });
    expect(await repo()).toBe("https://github.com/example-owls/map");
    // A closed sprint has numbers from the repo. They stay with the same one, in another way to write it, and go with the repo.
    const where = { teamId_sprint: { teamId, sprint: 1 } };
    const numbers = { featuresAll: 3, featuresDone: 2, featuresLeft: [7] };
    const closed = () => db.teamSprint.findUnique({ where, select: { goal: true, featuresAll: true, featuresDone: true, featuresLeft: true } });
    await db.teamSprint.create({ data: { teamId, sprint: 1, goal: "A map", closedAt: now, ...numbers } });
    expect(await team({ id: teamId, repoUrl: "https://github.com/Example-Owls/map.git" })).toEqual({ ok: true });
    expect(await closed()).toEqual({ goal: "A map", ...numbers });
    const nothing = { goal: "A map", featuresAll: null, featuresDone: null, featuresLeft: [] };
    expect(await team({ id: teamId, repoUrl: "https://github.com/example-owls/atlas" })).toEqual({ ok: true });
    expect(await closed()).toEqual(nothing);
    await db.teamSprint.update({ where, data: numbers });
    expect(await team({ id: teamId, repoUrl: "" })).toEqual({ ok: true });
    expect(await repo()).toBeNull();
    expect(await closed()).toEqual(nothing);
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
    expect(await teamsOf(db, as("ana"), readUse, noBackends)).toMatchObject([{ name: "Owls", others: [nameOnly("ben")], plans: true }]);
    // The dashboard links to a plan only when the team has one here.
    for (const change of [{ plansHere: false }, { plansHere: true, noProject: true, project: "", projectUrl: null, repoUrl: null }, { noProject: false, track: "DATA_SCIENCE" as const }]) {
      await db.team.updateMany({ where: { cohortId, name: "Owls" }, data: change });
      expect((await teamsOf(db, as("ana"), readUse, noBackends))[0]).not.toHaveProperty("plans");
    }
    await db.team.updateMany({ where: { cohortId, name: "Owls" }, data: { track: "WEB_DEV" } });
    expect(await teamsOf(db, as("dee"), readUse, noBackends)).toEqual([]);
    expect(await setMember(db, { actorId: ids.manager!, cohortId, userId: ids.ben!, as: "MEMBER", member: false })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Take them off the team first") });
    await dropFellow(db, { router, readUse }, { actorId: ids.manager!, cohortId, userId: ids.ben!, now }, fetcher);
    expect(await teamsOf(db, as("ana"), readUse, noBackends)).toMatchObject([{ others: [] }]);
    expect(await teamsOf(db, as("ben"), readUse, noBackends)).toEqual([]);
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.teams[0]!.members.map(({ is }) => is)).toEqual([null, "dropped"]);
  });
});

describe("a team's key", () => {
  it("is the team's and nobody else's, for one of its sites", async () => {
    expect(await own("hosted", "ana")).toEqual({ ok: true });
    expect(await give("hosted", "STAGING")).toEqual({ ok: true });
    expect(await db.routerKey.findUnique({ where: { routerId: keyId("hosted") }, select: { userId: true, teamId: true, environment: true } })).toEqual({ userId: null, teamId, environment: "STAGING" });
    expect(await keysOfTeam()).toEqual([{ routerId: keyId("hosted"), environment: "STAGING", partner: false }]);
    expect(await give("hosted", "PRODUCTION")).toEqual({ ok: true });
    // Two for one site, while staff swap an old one for a new one.
    expect(await give("own", "PRODUCTION")).toEqual({ ok: true });
    expect(await keysOfTeam()).toEqual([{ routerId: keyId("hosted"), environment: "PRODUCTION", partner: false }, { routerId: keyId("own"), environment: "PRODUCTION", partner: false }]);
    expect((await holders(staff("WEB_DEV"))).filter(({ keys }) => keys.includes(keyId("hosted")))).toMatchObject([{ id: teamId, as: "Team", environments: { [keyId("hosted")]: "PRODUCTION" } }]);
    expect(await own("hosted", "ben")).toEqual({ ok: true });
    expect(await keysOfTeam()).toEqual([{ routerId: keyId("own"), environment: "PRODUCTION", partner: false }]);
    expect(await db.auditLog.findMany({ where: { targetId: teamId, action: { startsWith: "router_key." } }, orderBy: { createdAt: "asc" }, select: { action: true, metadata: true, scopes: true } })).toMatchObject([
      { action: "router_key.given", metadata: { team: "Owls", environment: "STAGING" }, scopes: ["track:WEB_DEV"] },
      { action: "router_key.environment_set", metadata: { from: "STAGING", to: "PRODUCTION" }, scopes: ["track:WEB_DEV"] },
      { action: "router_key.given", scopes: ["track:WEB_DEV"] },
      { action: "router_key.taken_off", metadata: { team: "Owls", environment: "PRODUCTION" }, scopes: ["track:WEB_DEV"] },
    ]);
  });

  it("has one owner, also when something else than the platform writes it", async () => {
    await give("hosted");
    const change = (data: object) => db.routerKey.update({ where: { routerId: keyId("hosted") }, data });
    for (const data of [{ userId: ids.ana! }, { teamId: null }, { teamId: null, environment: null }, { environment: null }, { kind: "CODE" }]) await expect(change(data)).rejects.toThrow();
    const both = { routerId: "a1", kind: "MODELS", userId: "ana", team: { id: teamId, environment: "STAGING" } };
    expect([both, { ...both, userId: null }, { ...both, userId: null, team: { id: teamId } }].map((sent) => linkKeySchema.safeParse(sent).success)).toEqual([false, true, false]);
  });

  it("is never one for Claude Code, or of a team that isn't there", async () => {
    expect(await give("code", "STAGING", teamId, "CODE")).toMatchObject({ ok: false, status: 409 });
    await own("code", "ana", "CODE");
    expect(await give("code")).toMatchObject({ ok: false, status: 409 });
    expect(await give("own", "STAGING", "nothing")).toMatchObject({ ok: false, status: 404 });
    expect(await db.routerKey.count({ where: { teamId } })).toBe(0);
  });

  it("isn't a new one without a project, and the ones from before stay", async () => {
    await give("hosted", "STAGING");
    await own("own", "ana");
    await db.team.update({ where: { id: teamId }, data: { noProject: true, project: "", projectUrl: null, repoUrl: null } });
    try {
      const refused = { ok: false, status: 409, message: TEAM_WITHOUT_PROJECT };
      const maker = vi.fn<typeof fetch>();
      expect(await give("own")).toEqual(refused);
      expect(await give("brand-new")).toEqual(refused);
      expect(await createRouterKey(db, router, { actorId: ids.web!, userId: null, team: { id: teamId, environment: "STAGING" }, models: ["generate"], lastDay: null }, maker)).toEqual(refused);
      expect(maker).not.toHaveBeenCalled();
      // The one it has can still go to its other site.
      expect(await give("hosted", "PRODUCTION")).toEqual({ ok: true });
      expect(await keysOfTeam()).toEqual([{ routerId: keyId("hosted"), environment: "PRODUCTION", partner: false }]);
      expect((await holders(staff("WEB_DEV"))).find(({ id }) => id === teamId)).toMatchObject({ noProject: true, keys: [keyId("hosted")] });
    } finally {
      await db.team.update({ where: { id: teamId }, data: { noProject: false } });
    }
  });

  it("can be made for the team, without its name in the router", async () => {
    const maker = vi.fn<typeof fetch>(async () => Response.json({ id: keyId("new"), key: "sk-made-up-key-1", scopes: ["generate"] }, { status: 201 }));
    const make = (kind: "CODE" | "MODELS", id = teamId) => createRouterKey(db, router, { actorId: ids.web!, userId: null, team: { id, environment: "STAGING" }, models: kind === "CODE" ? ["code"] : ["generate"], lastDay: null }, maker);
    expect(await make("CODE")).toMatchObject({ ok: false, status: 409 });
    expect(await make("MODELS", "nothing")).toMatchObject({ ok: false, status: 404 });
    expect(maker).not.toHaveBeenCalled();
    expect(await make("MODELS")).toMatchObject({ ok: true, linked: true, recorded: true });
    expect(String(maker.mock.calls[0]![1]?.body)).not.toContain("Owls");
    expect(await keysOfTeam()).toEqual([{ routerId: keyId("new"), environment: "STAGING", partner: false }]);
    expect((await log("router_key.")).map(([action, scopes]) => [action, scopes])).toEqual(["create_asked", "created", "given"].map((action) => [`router_key.${action}`, ["track:WEB_DEV"]]));
  });

  it("is for the staff of the team's track, and nobody else's staff", async () => {
    await give("hosted");
    await own("own", "ana");
    for (const [who, refused] of [[staff("WEB_DEV"), false], [staff("DATA_SCIENCE"), true], [staff("COHORT_MANAGER"), true]] as const) {
      expect((await routerKeyRefusal(db, who, keyId("hosted"))) !== null).toBe(refused);
      expect((await teamRefusal(db, who, teamId)) !== null).toBe(refused);
      expect(keysSeenBy(who, await holders(who)).sees(keyId("hosted"))).toBe(!refused);
    }
    // An Admin sees every key, and changes the ones of a track only with its role.
    expect(await routerKeyRefusal(db, staff("ADMIN"), keyId("hosted"))).not.toBeNull();
    expect(keysSeenBy(staff("ADMIN"), await holders(staff("ADMIN"))).sees(keyId("hosted"))).toBe(true);
    // Someone who may handle staff's keys doesn't get a team's with it.
    const keysOfStaff: Who = { roles: ["STAFF"], staffRoles: [], extraPermissions: ["keys.staff"] };
    expect(await routerKeyRefusal(db, keysOfStaff, keyId("hosted"))).toMatch(/track/);
    expect(keysSeenBy(keysOfStaff, await holders(keysOfStaff)).sees(keyId("hosted"))).toBe(false);
  });

  it("shows everyone on the team what it used, and never the key, its id or a teammate's own keys", async () => {
    await member("ana");
    await member("ben");
    await give("hosted");
    await own("own", "ben");
    const parts = [{ name: "generate" as const, used: 0.31, limit: 3, unit: "usd" as const, period: "month" as const }];
    const use = async (): Promise<CodeUse> => ({ state: "ok", keys: [], models: [{ id: keyId("hosted"), name: "models-secret-name", state: "paused", expires: "2093-06-01T04:00:00.000Z", parts }, { id: keyId("own"), name: "models-ben" }] });
    const seen = await teamsOf(db, as("ana"), use, noBackends, now);
    expect(seen).toMatchObject([{ keys: [{ environment: "PRODUCTION", stopped: "is paused", lastDay: "May 31, 2093", parts }] }]);
    expect(Object.keys(seen[0]!.keys[0]!).sort()).toEqual(["environment", "lastDay", "name", "owner", "parts", "shares", "stopped"]);
    for (const hidden of [keyId("hosted"), keyId("own"), "models-"]) expect(JSON.stringify(seen)).not.toContain(hidden);
    expect(await teamsOf(db, as("ana"), async () => ({ state: "unavailable" }), noBackends, now)).toMatchObject([{ keys: [{ stopped: null, lastDay: null, parts: null }] }]);
    // Who owns the backend a key uses, and never their name. Staff see only whether it's a partner.
    const backend = `teams-${RUN}:own`;
    await db.backendKey.create({ data: { routerId: keyId("hosted"), backend, teamId, fellow: false, addedAt: now } });
    const owner = await db.backendOwner.create({ data: { backend, userId: ids.manager!, kind: "STAFF" } });
    expect(await teamsOf(db, as("ana"), use, noBackends, now)).toMatchObject([{ keys: [{ owner: "STAFF" }] }]);
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.teams[0]).toMatchObject({ keys: [{ partner: false }] });
    // For staff only while they have the role. The team is told whatever became of the owner.
    const tess = await db.user.create({ data: { name: `tess ${RUN}`, email: `teams-tess-${randomUUID()}@ctp-test.example`, role: "MENTOR", emailVerified: true } });
    made.push(tess.id);
    await db.backendOwner.update({ where: { id: owner.id }, data: { userId: tess.id, kind: "PARTNER" } });
    expect(await teamsOf(db, as("ana"), use, noBackends, now)).toMatchObject([{ keys: [{ owner: "PARTNER" }] }]);
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.teams[0]).toMatchObject({ keys: [{ partner: false }] });
    await db.user.update({ where: { id: tess.id }, data: { role: "EPL_PARTNER" } });
    expect(await teamsOf(db, as("ana"), use, noBackends, now)).toMatchObject([{ keys: [{ owner: "PARTNER" }] }]);
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.teams[0]).toMatchObject({ keys: [{ partner: true }] });
    await db.$transaction((tx) => endOwners(tx, ids.manager!, { userId: { in: [tess.id] } }));
    // The router knows where the key is, also when our own record of it is missing.
    await db.backendKey.deleteMany({ where: { backend } });
    const on = (partner: boolean) => async () => ({ state: "ok", uses: {}, backends: [{ id: backend, account: { partner, keys: [keyId("hosted")] } }] }) as unknown as Backends;
    expect(await teamsOf(db, as("ana"), use, on(true), now)).toMatchObject([{ keys: [{ owner: "OTHER" }] }]);
    expect(await teamsOf(db, as("ana"), use, on(false), now)).toMatchObject([{ keys: [{ owner: null }] }]);
    await member("ben", false);
    expect(await teamsOf(db, as("ben"), use, noBackends, now)).toEqual([]);
    await dropFellow(db, { router, readUse }, { actorId: ids.manager!, cohortId, userId: ids.ana!, now }, fetcher);
    expect(await teamsOf(db, as("ana"), use, noBackends, now)).toEqual([]);
  });

  it("stays on when a fellow of the team is dropped or removed, and staff can still pause and resume it", async () => {
    await give("hosted");
    await own("own", "ana");
    await member("ana");
    expect((await loadCohort(db, staff("COHORT_MANAGER"), slug, { shows: "members", now }))!.members.find(({ id }) => id === ids.ana)).toMatchObject({ keys: 1 });
    expect(await dropFellow(db, { router, readUse }, { actorId: ids.manager!, cohortId, userId: ids.ana!, now }, fetcher)).toMatchObject({ ok: true, keys: 1 });
    expect([state.get(keyId("hosted")), state.get(keyId("own"))]).toEqual(["active", "paused"]);
    const set = (name: string, to: "active" | "paused") => setKeyState(db, router, { actorId: ids.web!, routerId: keyId(name), state: to }, fetcher);
    expect(await set("hosted", "paused")).toEqual({ ok: true });
    expect(await set("hosted", "active")).toEqual({ ok: true });
    expect(await set("own", "active")).toMatchObject({ ok: false, status: 409 });
    expect(await removeAccount(db, { router, backends: null, pictures: null, now }, { actorId: ids.admin!, userId: ids.ana! }, fetcher)).toMatchObject({ ok: true });
    expect([state.get(keyId("hosted")), state.get(keyId("own"))]).toEqual(["active", "off"]);
    expect((await loadTeams(db, staff("WEB_DEV"), slug, "SPRING"))!.teams[0]).toMatchObject({ members: [], before: [{ to: now }], keys: [{ routerId: keyId("hosted"), environment: "PRODUCTION" }] });
  });
});

describe("an EPL partner", () => {
  const later = new Date("2099-01-01T12:00:00Z");
  const partner = (name: string, on = true) => setPartner(db, { actorId: ids.manager!, cohortId, userId: ids[name]!, partner: on });
  const follow = (...names: string[]) => team({ id: teamId, partners: names.map((name) => ids[name]!) });
  const sees = async (name: string, at = now) => (await teamsOfPartner(db, as(name, "EPL_PARTNER"), at)).map((one) => one.name);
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
    expect(await teamsOfPartner(db, as("tomas", "EPL_PARTNER"), now)).toEqual([{ name: "Owls", cohort: `teams ${RUN}, Spring`, project: "A map", projectUrl: null, repoUrl: null, members: [nameOnly("ana")] }]);
    expect(await sees("ivy")).toEqual([]);
    expect(await teamsOf(db, as("ana"), readUse, noBackends, now)).toMatchObject([{ partners: [`tomas ${RUN}`] }]);
    expect(await db.backendOwner.count({ where: { userId: ids.tomas! } })).toBe(0);
  });

  it("sees a member's picture and profile only when that profile is open to them, like a teammate does", async () => {
    await member("ana");
    await member("ben");
    await follow("tomas");
    const avatarKey = `${randomUUID()}.png`;
    const shown = async () => {
      const [[own], [partners]] = [await teamsOf(db, as("ana"), readUse, noBackends, now), await teamsOfPartner(db, as("tomas", "EPL_PARTNER"), now)];
      const ben = partners!.members.find(({ name }) => name === `ben ${RUN}`);
      expect(own!.others).toEqual([ben]);
      return ben;
    };
    const { publicId } = await db.profile.create({ data: { userId: ids.ben!, avatarKey, headline: "Not for the list" }, select: { publicId: true } });
    for (const visibility of ["PUBLIC", "PLATFORM"] as const) {
      await db.profile.update({ where: { userId: ids.ben! }, data: { visibility } });
      expect(await shown()).toEqual({ name: `ben ${RUN}`, profile: `/people/${publicId}`, image: `/api/avatars/${avatarKey}` });
    }
    await db.profile.update({ where: { userId: ids.ben! }, data: { visibility: "PRIVATE" } });
    expect(await shown()).toEqual(nameOnly("ben"));
    // Without a role, someone sees what a visitor sees.
    await db.profile.update({ where: { userId: ids.ben! }, data: { visibility: "PLATFORM" } });
    expect((await teamsOf(db, { ...as("ana"), roles: [] }, readUse, noBackends, now))[0]!.others).toEqual([nameOnly("ben")]);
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

  it("plans here until its staff say otherwise, and the log has it", async () => {
    const plans = async () => (await db.team.findUniqueOrThrow({ where: { id: teamId } })).plansHere;
    expect(await plans()).toBe(true);
    await team({ id: teamId, partners: [ids.tomas!], plansHere: false });
    expect(await plans()).toBe(false);
    // A change that doesn't mention it leaves it.
    await team({ id: teamId, project: "Another map" });
    expect(await plans()).toBe(false);
    expect((await db.auditLog.findMany({ where: { action: "team.changed", targetId: teamId }, orderBy: { createdAt: "asc" } })).map(({ metadata }) => (metadata as { to: { plans: string } }).to.plans)).toEqual(["doesn't plan on the platform", "doesn't plan on the platform"]);
  });

  it("stops planning here with its first partner, until its staff turn it on, and keeps what it wrote", async () => {
    const plans = async () => (await db.team.findUniqueOrThrow({ where: { id: teamId } })).plansHere;
    await db.teamSprint.create({ data: { teamId, sprint: 1, goal: "Search works", tryNext: "Smaller pull requests" } });
    await db.teamRole.create({ data: { teamId, sprint: 1, role: "TPM", userId: ids.ana! } });
    const wrote = () => Promise.all([db.teamSprint.findMany({ where: { teamId } }), db.teamRole.findMany({ where: { teamId } })]);
    const before = await wrote();
    // Nobody said anything about planning.
    await team({ id: teamId, partners: [ids.tomas!] });
    expect(await plans()).toBe(false);
    expect((await db.auditLog.findFirstOrThrow({ where: { action: "team.changed", targetId: teamId }, orderBy: { createdAt: "desc" } })).metadata).toMatchObject({ from: { plans: "plans on the platform" }, to: { plans: "doesn't plan on the platform" } });
    await team({ id: teamId, plansHere: true });
    expect(await plans()).toBe(true);
    // It stays on when something else changes.
    await team({ id: teamId, partners: [ids.tomas!], project: "Another map" });
    expect(await plans()).toBe(true);
    await team({ id: teamId, plansHere: false });
    expect(await wrote()).toEqual(before);
  });

  it("has Brainstorm only when its staff turn it on, and never with a partner, without a project or while it plans somewhere else", async () => {
    const has = async () => (await db.team.findUniqueOrThrow({ where: { id: teamId } })).brainstorms;
    expect(await has()).toBe(false);
    await team({ id: teamId, brainstorms: true });
    expect(await has()).toBe(true);
    // A change that doesn't mention it leaves it.
    await team({ id: teamId, project: "Another map" });
    expect(await has()).toBe(true);
    await team({ id: teamId, partners: [ids.tomas!] });
    expect(await has()).toBe(false);
    await team({ id: teamId, brainstorms: true });
    expect(await has()).toBe(false);
    await team({ id: teamId, partners: [], brainstorms: true });
    await team({ id: teamId, plansHere: false });
    expect(await has()).toBe(false);
    await team({ id: teamId, plansHere: true, brainstorms: true });
    await team({ id: teamId, noProject: true });
    expect(await has()).toBe(false);
    expect((await db.auditLog.findMany({ where: { action: "team.changed", targetId: teamId }, orderBy: { createdAt: "asc" }, take: 1 })).map(({ metadata }) => metadata)).toMatchObject([{ from: { brainstorm: null }, to: { brainstorm: "has Brainstorm" } }]);
  });

  it("ends what the platform kept from GitHub about the team's repo, as soon as staff save it", async () => {
    const name = `made-up-${RUN}/map`;
    const kept = () => db.gitHubRepo.count({ where: { fullName: name } });
    await db.gitHubRepo.create({ data: { id: `teams-${RUN}`, installationId: "1", fullName: name } });
    expect(await team({ id: teamId, repoUrl: `https://github.com/${name.toUpperCase()}` })).toEqual({ ok: true });
    expect(await kept()).toBe(1);
    expect(await follow("tomas")).toEqual({ ok: true });
    expect(await kept()).toBe(0);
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
    expect(await teamsOf(db, as("ana"), readUse, noBackends, later)).toMatchObject([{ name: "Owls", partners: [] }]);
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
