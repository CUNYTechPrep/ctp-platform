// Teams that staff connected, against the local Postgres (DATABASE_URL). Fixtures have a per-run suffix
// and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createNodeClient } from "../db-node";
import { twoSemesters } from "../dev-data/test-cohort";
import type { StaffRole } from "../permissions";
import { loadManager } from "../admin/managers";
import { loadTaughtTeams, loadTeams, saveTeam } from "./service";
import { sharedProjectSchema } from "./shared";
import { saveSharedProject, sharedWith } from "./shared-projects";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const db = createNodeClient(url);
const RUN = randomUUID().slice(0, 8);
const [made, cohorts]: string[][] = [[], []];
let [cohortId, slug] = ["", ""];
let ids: Record<string, string> = {};
let teams: Record<string, string> = {};

const addTeam = async (name: string, track: "WEB_DEV" | "DATA_SCIENCE" = "WEB_DEV", term: "FALL" | "SPRING" = "SPRING") => {
  expect(await saveTeam(db, { actorId: ids.both!, id: null, cohortId, term, track, name, sectionId: null, project: "", projectUrl: "" })).toEqual({ ok: true });
  teams[name] = (await db.team.findFirstOrThrow({ where: { cohortId, name }, select: { id: true } })).id;
};
const share = (names: string[], more: { id?: string | null; name?: string; kind?: "APP" | "HELP"; stop?: true; was?: string[] } = {}, actor = "web") => saveSharedProject(db, { actorId: ids[actor]!, id: null, cohortId, term: "SPRING", kind: "APP", name: "Campus", about: "One map", teams: names.map((name) => teams[name]!), ...more });
const project = () => db.sharedProject.findFirstOrThrow({ where: { cohortId }, select: { id: true } });
const others = async (name: string) => (await sharedWith(db, [teams[name]!])).get(teams[name]!)?.app?.others.map((one) => one.name) ?? null;
const helps = async (name: string) => (await sharedWith(db, [teams[name]!])).get(teams[name]!)?.help.map((one) => [one.name, ...one.others.map((other) => other.name)]) ?? [];
const partners = (name: string, ...who: string[]) => saveTeam(db, { actorId: ids.both!, id: teams[name]!, cohortId, term: "SPRING", track: "WEB_DEV", name, sectionId: null, project: "", projectUrl: "", partners: who.map((one) => ids[one]!) });

beforeEach(async () => {
  [ids, teams] = [{}, {}];
  const make = async (name: string, role: "STAFF" | "EPL_PARTNER" | "FELLOW", staffRoles: StaffRole[] = []) => {
    const user = await db.user.create({ data: { name: `${name} ${RUN}`, email: `shared-${name}-${randomUUID()}@ctp-test.example`, role, emailVerified: true, ...(role === "STAFF" ? { staffAccess: { create: { staffRoles } } } : {}) } });
    made.push((ids[name] = user.id));
  };
  await make("both", "STAFF", ["WEB_DEV", "DATA_SCIENCE"]);
  await make("web", "STAFF", ["WEB_DEV"]);
  await make("data", "STAFF", ["DATA_SCIENCE"]);
  await make("fellow", "FELLOW");
  await make("tomas", "EPL_PARTNER");
  await make("ivy", "EPL_PARTNER");
  slug = `shared-${randomUUID()}`;
  ({ id: cohortId } = await db.cohort.create({ data: { name: `shared ${RUN}`, ...twoSemesters(slug) } }));
  cohorts.push(cohortId);
  for (const name of ["tomas", "ivy"]) await db.partnerCohort.create({ data: { userId: ids[name]!, cohortId } });
  for (const name of ["Owls", "Larks", "Boats"]) await addTeam(name);
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: made } } });
  await db.cohort.deleteMany({ where: { id: { in: cohorts } } });
  await db.user.deleteMany({ where: { id: { in: made } } });
  await db.$disconnect();
});

describe("what the browser may send", () => {
  const body = { id: null, cohortId: "c", term: "SPRING", kind: "APP", name: "Campus", about: "One map", teams: ["a", "b"] };
  it("needs two different teams, or none to stop one that's there", () => {
    expect(sharedProjectSchema.safeParse(body).success).toBe(true);
    for (const teams of [[], ["a"], ["a", "a"]]) expect(sharedProjectSchema.safeParse({ ...body, teams }).success).toBe(false);
    expect(sharedProjectSchema.safeParse({ ...body, id: "x", teams: [] }).success).toBe(true);
    expect([sharedProjectSchema.safeParse({ ...body, stop: true }).success, sharedProjectSchema.safeParse({ ...body, id: "x", teams: [], stop: true }).success]).toEqual([false, true]);
    expect(sharedProjectSchema.safeParse({ ...body, about: "Two\nlines" }).success).toBe(false);
    const { kind: _kind, ...without } = body;
    for (const wrong of [without, { ...body, kind: "OTHER" }]) expect(sharedProjectSchema.safeParse(wrong).success).toBe(false);
  });
});

describe("connected teams", () => {
  it("tells each of its teams who the others are, until it stops", async () => {
    expect(await share(["Owls", "Larks"])).toEqual({ ok: true });
    expect([await others("Owls"), await others("Larks"), await others("Boats")]).toEqual([["Larks"], ["Owls"], null]);
    const { id } = await project();
    expect(await share(["Owls", "Boats"], { id })).toEqual({ ok: true });
    expect([await others("Owls"), await others("Larks")]).toEqual([["Boats"], null]);
    expect(await share([], { id })).toEqual({ ok: true });
    expect([await others("Owls"), await others("Boats")]).toEqual([null, null]);
    expect(await db.team.count({ where: { cohortId } })).toBe(3);
    const log = await db.auditLog.findMany({ where: { targetId: id }, orderBy: { createdAt: "asc" }, select: { action: true, scopes: true } });
    expect(log.map(({ action }) => action)).toEqual(["team.shared_created", "team.shared_changed", "team.shared_changed"]);
    // Also the last one, when no team was left.
    for (const { scopes } of log) expect(scopes).toContain("track:WEB_DEV");
  });

  it("keeps a name that someone changed when another one stops the sharing", async () => {
    await share(["Owls", "Larks"]);
    const { id } = await project();
    expect(await share(["Owls", "Larks"], { id, name: "New name" })).toEqual({ ok: true });
    expect(await share([], { id, stop: true })).toEqual({ ok: true });
    expect(await db.sharedProject.findUniqueOrThrow({ where: { id }, select: { name: true, teams: true } })).toEqual({ name: "New name", teams: [] });
  });

  it("isn't changed from a window that was opened before someone else changed its teams", async () => {
    await share(["Owls", "Larks"]);
    const { id } = await project();
    const was = [teams.Larks!, teams.Owls!];
    expect(await share(["Owls", "Larks", "Boats"], { id, was })).toEqual({ ok: true });
    expect(await share(["Owls", "Larks"], { id, was })).toMatchObject({ ok: false, status: 409 });
    expect(await others("Boats")).toEqual(["Larks", "Owls"]);
    // Someone who may not change it isn't told anything about its teams.
    expect(await share(["Owls", "Larks"], { id, was }, "data")).toMatchObject({ ok: false, status: 403 });
  });

  it("lets a team help several others and be in one app too", async () => {
    await addTeam("Foxes");
    expect(await share(["Owls", "Larks"])).toEqual({ ok: true });
    expect(await share(["Owls", "Boats"], { name: "Buddies", kind: "HELP" })).toEqual({ ok: true });
    expect(await share(["Owls", "Larks", "Foxes"], { name: "More buddies", kind: "HELP" })).toEqual({ ok: true });
    expect([await others("Owls"), await helps("Owls")]).toEqual([["Larks"], [["Buddies", "Boats"], ["More buddies", "Foxes", "Larks"]]]);
    expect([await others("Boats"), await helps("Boats")]).toEqual([null, [["Buddies", "Owls"]]]);
  });

  it("changes its kind only when none of its teams is in another app", async () => {
    await share(["Owls", "Larks"]);
    await share(["Larks", "Boats"], { name: "Buddies", kind: "HELP" });
    const { id } = await db.sharedProject.findFirstOrThrow({ where: { cohortId, name: "Buddies" }, select: { id: true } });
    expect(await share(["Larks", "Boats"], { id, name: "Buddies", kind: "APP" })).toMatchObject({ ok: false, status: 409, message: "Larks is in Campus already. A team can only be in one app." });
    expect(await helps("Larks")).toEqual([["Buddies", "Boats"]]);
    expect(await share(["Owls", "Larks"], { id: (await db.sharedProject.findFirstOrThrow({ where: { cohortId, name: "Campus" }, select: { id: true } })).id, kind: "HELP" })).toEqual({ ok: true });
    expect(await share(["Larks", "Boats"], { id, name: "Buddies", kind: "APP" })).toEqual({ ok: true });
    expect([await others("Larks"), await helps("Larks")]).toEqual([["Boats"], [["Campus", "Owls"]]]);
  });

  it("is one app at most in the database too", async () => {
    await share(["Owls", "Larks"]);
    const { id: sharedId, semesterId } = await db.sharedProject.create({ data: { cohortId, semesterId: (await db.sharedProject.findFirstOrThrow({ where: { cohortId } })).semesterId, name: "Other", about: "Other" } });
    await expect(db.sharedProjectTeam.create({ data: { sharedId, teamId: teams.Owls!, semesterId, app: true } })).rejects.toThrow();
  });

  it("has teams that are in no other app, and a name of its own", async () => {
    await share(["Owls", "Larks"]);
    expect(await share(["Larks", "Boats"], { name: "Other" })).toMatchObject({ ok: false, status: 409, message: "Larks is in Campus already. A team can only be in one app." });
    await addTeam("Foxes");
    expect(await share(["Foxes", "Boats"], { name: "CAMPUS" })).toMatchObject({ ok: false, status: 409 });
    await addTeam("Leaves", "WEB_DEV", "FALL");
    expect(await share(["Leaves", "Boats"], { name: "Other" })).toMatchObject({ ok: false, status: 409 });
    expect(await others("Boats")).toBeNull();
  });

  it("is for the staff of every track in it", async () => {
    await addTeam("Trains", "DATA_SCIENCE");
    for (const actor of ["data", "fellow"]) expect(await share(["Owls", "Larks"], {}, actor)).toMatchObject({ ok: false, status: 403 });
    for (const actor of ["web", "data"]) expect(await share(["Owls", "Trains"], {}, actor)).toMatchObject({ ok: false, status: 403 });
    expect(await share(["Owls", "Trains"], {}, "both")).toEqual({ ok: true });
    const { id } = await project();
    // Leaving the other track's team out doesn't get around it.
    expect(await share(["Owls", "Larks"], { id })).toMatchObject({ ok: false, status: 403 });
    expect(await share([], { id })).toMatchObject({ ok: false, status: 403 });
    const mine = async (name: string) => (await loadTeams(db, (await loadManager(db, ids[name]!))!, slug, "SPRING"))!.shared.map((one) => one.mine);
    expect([await mine("web"), await mine("both")]).toEqual([[false], [true]]);
  });

  it("isn't for an instructor to change", async () => {
    const semester = await db.semester.findFirstOrThrow({ where: { cohortId, term: "SPRING" }, select: { id: true } });
    await db.user.update({ where: { id: ids.fellow! }, data: { role: "INSTRUCTOR", teachingTracks: { create: { instructor: ["WEB_DEV"], ta: [] } } } });
    await db.section.create({ data: { semesterId: semester.id, cohortId, track: "WEB_DEV", name: "Friday", slug: `s-${RUN}`, members: { create: { userId: ids.fellow!, role: "INSTRUCTOR", githubLogin: `shared-${RUN}` } } } });
    // They may change the teams themselves.
    expect(await loadManager(db, ids.fellow!)).toMatchObject({ teaches: [{ semesterId: semester.id, track: "WEB_DEV" }] });
    expect(await share(["Owls", "Larks"], {}, "fellow")).toMatchObject({ ok: false, status: 403 });
    // Their page has the projects of the teams they teach.
    for (const name of ["Trains", "Trams"]) await addTeam(name, "DATA_SCIENCE");
    expect([await share(["Owls", "Larks"]), await share(["Trains", "Trams"], { name: "Delays" }, "data")]).toEqual([{ ok: true }, { ok: true }]);
    const [page] = await loadTaughtTeams(db, (await loadManager(db, ids.fellow!))!, async () => ({ state: "off" }));
    expect(page!.shared.map(({ name }) => name)).toEqual(["Campus"]);
  });
});

describe("teams with an EPL partner", () => {
  it("share only with teams of the same partner", async () => {
    await partners("Owls", "tomas");
    expect(await share(["Owls", "Larks"])).toMatchObject({ ok: false, status: 409 });
    await partners("Larks", "ivy");
    expect(await share(["Owls", "Larks"])).toMatchObject({ ok: false, status: 409 });
    await partners("Larks", "tomas");
    expect(await share(["Owls", "Larks"])).toEqual({ ok: true });
  });

  it("all have a project, for as long as they share one", async () => {
    const without = (name: string) => saveTeam(db, { actorId: ids.both!, id: teams[name]!, cohortId, term: "SPRING", track: "WEB_DEV", name, sectionId: null, noProject: true, project: "", projectUrl: "" });
    expect(await without("Boats")).toEqual({ ok: true });
    expect(await share(["Owls", "Boats"])).toMatchObject({ ok: false, status: 409, message: "Boats has no project, so it can't be connected with others." });
    await share(["Owls", "Larks"]);
    expect(await without("Owls")).toMatchObject({ ok: false, status: 409 });
    expect(await others("Owls")).toEqual(["Larks"]);
  });

  it("can't get another partner while they share", async () => {
    await share(["Owls", "Larks"]);
    expect(await partners("Owls", "tomas")).toMatchObject({ ok: false, status: 409 });
    expect(await db.teamPartner.count({ where: { teamId: teams.Owls! } })).toBe(0);
    expect(await others("Owls")).toEqual(["Larks"]);
  });

  it("stop sharing when it isn't the same partner anymore, however that came", async () => {
    for (const name of ["Owls", "Larks"]) await partners(name, "tomas", "ivy");
    expect(await share(["Owls", "Larks"])).toEqual({ ok: true });
    await db.teamPartner.deleteMany({ where: { teamId: teams.Larks!, userId: ids.ivy! } });
    expect([await others("Owls"), await others("Larks")]).toEqual([null, null]);
    expect((await loadTeams(db, (await loadManager(db, ids.web!))!, slug, "SPRING"))!.shared).toMatchObject([{ name: "Campus", off: true }]);
  });
});
