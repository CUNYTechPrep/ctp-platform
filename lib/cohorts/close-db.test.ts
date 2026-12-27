// Finishing a cohort and its router keys, against the local Postgres (DATABASE_URL) and a made-up router: which keys
// stop, which stay on, and what comes back. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { CodeUse } from "../ai/code-use";
import { linkKey } from "../ai/router-keys";
import { setKeyState } from "../ai/stop-router-key";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import type { StaffRole, Who } from "../permissions";
import { rolesOf, type Role } from "../roles";
import { finishCohort, loadClosing, resumeAfterReopening } from "./close";
import { dropFellow } from "./drop";
import { inSemester, twoSemesters } from "../dev-data/test-cohort";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const now = new Date("2093-06-10T17:00:00Z");
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const made: string[] = [];
const cohorts: string[] = [];
let ids: Record<string, string> = {};
let [cohortId, other, teamId] = ["", "", ""];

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
const readUse = async (): Promise<CodeUse> => ({ state: "ok", keys: [], models: [...state].map(([id, is]) => ({ id, name: `name-${id}`, ...(is === "active" ? {} : { state: is }) })) });
const tools = { router, readUse };
const keyId = (name: string) => `${name}-${ids.ana!.slice(-6)}`;
const states = (...names: string[]) => names.map((name) => state.get(keyId(name)));
const finish = (people: string[], keys: string[], more: Partial<Parameters<typeof finishCohort>[1]> = {}, actor = "manager", words = `close cohort close ${RUN}`) => finishCohort(db, { ...tools, ...more }, { actorId: ids[actor]!, cohortId, userIds: people.map((name) => ids[name]!), keys: keys.map(keyId), words, now }, fetcher);
const accountRoles = async (name: string) => rolesOf(await db.user.findUniqueOrThrow({ where: { id: ids[name]! } }));
const manager: Who = { roles: ["STAFF"], staffRoles: ["COHORT_MANAGER"], extraPermissions: [] };
const page = async () => Object.fromEntries((await loadClosing(db, manager, cohortId, await readUse(), now)).keys.map(({ routerId, stays }) => [routerId.split("-")[0], stays]));

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetcher.mockClear();
  state.clear();
  broken.clear();
  ids = {};
  const make = async (name: string, role: Role, staffRoles: StaffRole[] = []) => {
    const user = await db.user.create({ data: { name: `${name} ${RUN}`, email: `close-${name}-${randomUUID()}@ctp-test.example`, role, emailVerified: true, ...(role === "STAFF" ? { staffAccess: { create: { staffRoles } } } : {}) } });
    made.push((ids[name] = user.id));
  };
  await make("admin", "STAFF", ["ADMIN"]);
  await make("manager", "STAFF", ["COHORT_MANAGER"]);
  await make("web", "STAFF", ["WEB_DEV"]);
  for (const name of ["ana", "ben", "both", "gone"]) await make(name, "FELLOW");
  await make("alum", "ALUMNI");
  const cohort = async (endsOn: string | null) => {
    const { id } = await db.cohort.create({ data: { name: `close ${RUN}`, ...twoSemesters(`close-${randomUUID()}`), endsOn: endsOn ? new Date(endsOn) : null } });
    cohorts.push(id);
    return id;
  };
  [cohortId, other] = [await cohort("2093-05-14"), await cohort(null)];
  await db.cohortMembership.createMany({ data: ["ana", "ben", "both", "gone", "alum"].map((name) => ({ userId: ids[name]!, cohortId, role: "FELLOW" as const })) });
  await db.cohortMembership.create({ data: { userId: ids.both!, cohortId: other, role: "FELLOW" } });
  await db.cohortMembership.update({ where: { userId_cohortId: { userId: ids.gone!, cohortId } }, data: { droppedAt: now } });
  ({ id: teamId } = await db.team.create({ data: { ...inSemester(cohortId), track: "WEB_DEV", name: "Owls" }, select: { id: true } }));
  const key = async (name: string, holder: string, more: { is?: "paused" | "off"; team?: boolean; kind?: "CODE" } = {}) => {
    state.set(keyId(name), more.is ?? "active");
    await db.routerKey.create({ data: { routerId: keyId(name), kind: more.kind ?? "MODELS", ...(more.team ? { teamId, environment: "PRODUCTION" as const } : { userId: ids[holder]! }) } });
  };
  await key("code", "ana", { kind: "CODE" });
  await key("team", "ana", { team: true });
  await key("held", "ana", { is: "paused" });
  await key("ben", "ben");
  await key("both", "both");
  await key("gone", "gone");
  await key("hosted", "gone", { team: true });
  await key("alum", "alum");
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: made } }, { targetId: { in: made } }] } });
  await db.cohort.deleteMany({ where: { id: { in: cohorts } } });
  await db.user.deleteMany({ where: { id: { in: made } } });
  await prisma.$disconnect();
});

describe("finishing a cohort", () => {
  it("pauses the keys of its fellows and alumni, and leaves a team's on", async () => {
    // One that's paused already isn't news, and a drop took care of its own.
    expect(await page()).toEqual({ code: null, team: "team", hosted: "team", ben: null, both: "still", alum: null });
    expect(await finish(["ana", "ben"], ["code", "ben", "alum"])).toEqual({ ok: true, keys: 3 });
    expect(states("code", "ben", "alum")).toEqual(["paused", "paused", "paused"]);
    expect(states("team", "hosted", "both", "gone")).toEqual(["active", "active", "active", "active"]);
    expect([await accountRoles("ana"), await accountRoles("ben"), await accountRoles("both")]).toEqual([["ALUMNI"], ["ALUMNI"], ["FELLOW"]]);
    expect(await db.auditLog.findMany({ where: { targetId: cohortId }, select: { action: true, metadata: true } })).toEqual([{ action: "cohort.finished", metadata: { cohortId, people: 2, keys: 3 } }]);
  });

  it("leaves the keys of a fellow who isn't becoming an alum now", async () => {
    expect(await finish(["ana"], ["code", "alum"])).toEqual({ ok: true, keys: 2 });
    expect(states("ben")).toEqual(["active"]);
  });

  it("pauses nothing that staff haven't seen on the page", async () => {
    expect(await finish(["ana", "ben"], ["code", "ben"])).toMatchObject({ ok: false, status: 409 });
    expect(fetcher).not.toHaveBeenCalled();
    expect(await accountRoles("ana")).toEqual(["FELLOW"]);
  });

  it("doesn't pause a key that became a team's since the page was opened", async () => {
    await linkKey(db, { actorId: ids.admin!, routerId: keyId("ben"), kind: "MODELS", userId: null, team: { id: teamId, environment: "STAGING" } });
    expect(await finish(["ana", "ben"], ["code", "ben", "alum"])).toEqual({ ok: true, keys: 2 });
    expect(states("ben")).toEqual(["active"]);
  });

  it("makes nobody an alum without the router's word for each key, and goes on from there", async () => {
    broken.add(keyId("ben"));
    expect(await finish(["ana", "ben"], ["code", "ben", "alum"])).toMatchObject({ ok: false, status: 502, message: expect.stringContaining("Nobody became an alum. Paused already: keys") });
    expect(await accountRoles("ana")).toEqual(["FELLOW"]);
    broken.clear();
    expect(await finish(["ana", "ben"], ["ben"])).toEqual({ ok: true, keys: 1 });
    expect(await db.routerKey.count({ where: { pausedByCohortId: cohortId } })).toBe(3);
  });

  it.each([["isn't set up", { router: null }], ["doesn't answer", { readUse: async () => ({ state: "unavailable" }) as const }]])("changes nothing when the router %s", async (_, more) => {
    expect(await finish(["ana"], ["code", "alum"], more)).toMatchObject({ ok: false, status: 503 });
    expect(await accountRoles("ana")).toEqual(["FELLOW"]);
  });

  it("can pause what alumni of a finished cohort still have", async () => {
    expect(await finish([], ["alum"])).toEqual({ ok: true, keys: 1 });
    expect(await db.auditLog.findFirst({ where: { targetId: cohortId }, select: { action: true } })).toEqual({ action: "cohort.keys_paused" });
    expect(await finish([], ["alum"])).toMatchObject({ ok: false, status: 409 });
  });

  it("is for whoever looks after cohorts, and touches no key for anyone else", async () => {
    expect(await finish(["ana"], ["code", "alum"], {}, "web")).toMatchObject({ ok: false, status: 403 });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

it("asks for the words, with this cohort's own name", async () => {
  for (const words of ["", "close cohort", "close cohort c11", `close ${RUN}`]) expect(await finish(["ana", "ben"], ["code", "ben", "alum"], {}, "manager", words)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(`Type "close cohort close ${RUN.toLowerCase()}" first.`) });
  expect(states("code", "ben", "alum")).toEqual(["active", "active", "active"]);
  expect(await accountRoles("ana")).toEqual(["FELLOW"]);
  expect(await finish(["ana", "ben"], ["code", "ben", "alum"], {}, "manager", `  Close COHORT close ${RUN} `)).toMatchObject({ ok: true });
});

describe("opening it again", () => {
  const reopen = () => resumeAfterReopening(db, router, { actorId: ids.admin!, cohortId, now }, fetcher);

  const fellowAgain = (name: string) => db.user.update({ where: { id: ids[name]! }, data: { role: "FELLOW", extraRoles: [] } });

  it("leaves the keys of its alumni paused", async () => {
    await finish(["ana", "ben"], ["code", "ben", "alum"]);
    await db.cohort.update({ where: { id: cohortId }, data: { endsOn: new Date("2093-07-01") } });
    expect(await loadClosing(db, manager, cohortId, await readUse(), now)).toMatchObject({ paused: 3, resuming: 0 });
    fetcher.mockClear();
    expect(await reopen()).toEqual({ keys: 0, stillPaused: 0 });
    expect(fetcher).not.toHaveBeenCalled();
    expect(states("code", "ben", "alum")).toEqual(["paused", "paused", "paused"]);
    await fellowAgain("ben");
    expect(await loadClosing(db, manager, cohortId, await readUse(), now)).toMatchObject({ paused: 3, resuming: 1 });
    expect(await reopen()).toEqual({ keys: 1, stillPaused: 0 });
    expect(states("code", "ben", "alum")).toEqual(["paused", "active", "paused"]);
  });

  it("resumes only the keys that finishing it paused", async () => {
    await finish(["ana", "ben"], ["code", "ben", "alum"]);
    await fellowAgain("ana");
    await fellowAgain("ben");
    await fellowAgain("alum");
    // Still over, for example after a change of its name.
    expect(await reopen()).toEqual({ keys: 0, stillPaused: 0 });
    // Staff paused this one themselves since.
    await setKeyState(db, router, { actorId: ids.admin!, routerId: keyId("ben"), state: "paused" }, fetcher);
    broken.add(keyId("alum"));
    await db.cohort.update({ where: { id: cohortId }, data: { endsOn: new Date("2093-07-01") } });
    expect(await reopen()).toEqual({ keys: 1, stillPaused: 1 });
    expect(states("code", "ben", "alum", "held")).toEqual(["active", "paused", "paused", "paused"]);
    broken.clear();
    expect(await reopen()).toEqual({ keys: 1, stillPaused: 0 });
  });
});

it("a drop says when it left keys on", async () => {
  expect(await dropFellow(db, tools, { actorId: ids.manager!, cohortId, userId: ids.both!, now }, fetcher)).toEqual({ ok: true, keys: 0, stillPaused: 0, kept: 1 });
  expect(states("both")).toEqual(["active"]);
});
