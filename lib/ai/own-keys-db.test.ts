import { inspect } from "node:util";
// People making their own router keys, against the local Postgres (DATABASE_URL) and a made-up router.
// Every fixture has a per-run suffix and is removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import type { ModelName } from "./models";
import type { Role } from "../../generated/prisma-node/enums";
import type { Backends } from "./backends";
import type { CodeUse, ModelKey } from "./code-use";
import { createRouterKey, createStaffKey } from "./create-router-key";
import { TEAM_WITHOUT_PROJECT } from "./key-owner";
import { createOwnKey, loadNewKey, loadOwnKeys, loadTeamLimits, newOwnKeySchema, turnOffOwnKey, whyNoMore } from "./own-keys";
import { hasOwnKeys, sharedRefusal } from "./router-keys";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the own keys tests (see .env)");

const RUN = randomUUID().slice(0, 6);
const prisma = createNodeClient(DATABASE_URL);
const db = prisma;
const NAMES = ["ana", "ben", "cy", "dropped", "left", "alum", "ta", "partner", "staff"] as const;
type Who = (typeof NAMES)[number];
const people = {} as Record<Who, string>;
let cohortId = "", semesterId = "", sectionId = "", teamId = "";
const noBackends = async (): Promise<Backends> => ({ state: "off" });
const SECRET = "sk-made-up-secret-part";
const maker = { url: "https://router.example/admin/keys", token: "made-up-create" };
const stopper = { ...maker, token: "made-up-pause" };
const limiter = { ...maker, token: "made-up-limits" };

/** A small router: it makes keys, shares limits, and turns keys off. */
function madeUpRouter({ sharing = true, status = 201, ignoresSharing = false, limits = 200, general = [["code", 3], ["generate", 3]] }: { /** The limits for every key. Null when it doesn't say. */ general?: [string, number][] | null; /** What it answers to limits for one key. */ limits?: number; sharing?: boolean; status?: number; ignoresSharing?: boolean } = {}) {
  const keys = new Map<string, ModelKey & { scopes: string[] }>();
  const asked: { url: string; body: Record<string, unknown>; token: string | null }[] = [];
  let next = 0;
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? "{}")) as { name: string; scopes?: string[]; expires?: string | null; shares_with?: string; state?: "off" };
    asked.push({ url, body, token: new Headers(init?.headers).get("authorization") });
    if (url.endsWith("/admin/limits")) return general ? Response.json({ limits: Object.fromEntries(general.map(([name, value]) => [name, { value, default: value, set: false, max: 100, unit: "usd", period: "month" }])) }) : new Response(null, { status: 500 });
    const limited = /\/keys\/([^/]+)\/limits$/.exec(url)?.[1];
    if (limited) {
      if (limits !== 200) return Response.json(limits === 409 ? { error: { code: "over_backend_limit" }, over: [{ backend: "anthropic:main", over: 5 }] } : {}, { status: limits });
      return Response.json({ id: limited });
    }
    const id = /\/keys\/([^/]+)\/state$/.exec(url)?.[1];
    if (id) {
      keys.set(id, { ...keys.get(id)!, state: "off" });
      return Response.json({ id, state: body.state });
    }
    if (status !== 201) return Response.json(status === 409 ? { error: { code: "over_backend_limit" }, over: [{ backend: "anthropic:main", over: 5 }] } : {}, { status });
    const made = `${RUN}-${next++}-${randomUUID().slice(0, 4)}`;
    const shares = body.shares_with && !ignoresSharing ? (keys.get(body.shares_with)?.shares ?? body.shares_with) : undefined;
    const scopes = body.scopes ?? ["generate"];
    keys.set(made, { id: made, name: body.name, scopes, ...(shares ? { shares } : {}), ...(body.expires ? { expires: body.expires } : {}), parts: [{ name: scopes[0] === "code" ? "code" : "generate", used: 1, limit: 3, unit: "usd", period: "month" }] });
    return Response.json({ id: made, key: SECRET, scopes, ...(shares ? { shares } : {}), ...(body.expires ? { expires: body.expires } : {}) }, { status: 201 });
  });
  const use = async (): Promise<CodeUse> => ({ state: "ok", ...(sharing ? { sharing: true as const } : {}), keys: [...keys.values()].filter(({ scopes }) => scopes.includes("code")).map((key) => ({ ...key, can: key.scopes, used: 1, limit: 3 })), models: [...keys.values()].filter(({ scopes }) => !scopes.includes("code")).map((key) => ({ ...key, can: key.scopes })) });
  return { keys, asked, fetcher, use, routers: { maker, stopper, limiter, readUse: use } };
}
const make = (router: ReturnType<typeof madeUpRouter>, who: Who, name = "Laptop", team?: "PRODUCTION" | "STAGING") => createOwnKey(db, router.routers, { userId: people[who], name, models: team ? ["generate"] : ["code"], ...(team ? { team: { id: teamId, environment: team } } : {}) }, router.fetcher);
const rowsOf = (who: Who) => db.routerKey.findMany({ where: { userId: people[who] }, orderBy: { createdAt: "asc" } });
const later = async () => {
  await db.routerKey.deleteMany({ where: { OR: [{ userId: { in: Object.values(people) } }, { teamId }] } });
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: Object.values(people) } }, { targetId: teamId }] } });
};
let logged: string[] = [];

beforeAll(async () => {
  const cohort = await db.cohort.create({ data: { name: `Own ${RUN}`, slug: `own-${RUN}`, startsOn: new Date("2026-08-31"), semesters: { create: [{ term: "SPRING", slug: `own-${RUN}-spring`, startsOn: new Date("2026-09-01") }] } }, select: { id: true, semesters: { select: { id: true } } } });
  [cohortId, semesterId] = [cohort.id, cohort.semesters[0]!.id];
  sectionId = (await db.section.create({ data: { cohortId, semesterId, name: "Friday", slug: `own-${RUN}`, track: "WEB_DEV" } })).id;
  teamId = (await db.team.create({ data: { name: `Owls ${RUN}`, cohortId, semesterId, track: "WEB_DEV" } })).id;
  const roles: Partial<Record<Who, Role>> = { alum: "ALUMNI", ta: "TA", partner: "EPL_PARTNER", staff: "STAFF" };
  for (const who of NAMES) {
    const role = roles[who] ?? "FELLOW";
    people[who] = (await db.user.create({ data: { name: `${who} ${RUN}`, email: `own-${who}-${RUN}@ctp-test.example`, role, ...(who === "ta" ? { teachingTracks: { create: { ta: ["WEB_DEV"] } } } : {}) } })).id;
    if (role === "FELLOW" || role === "ALUMNI") await db.cohortMembership.create({ data: { userId: people[who], cohortId, role, ...(who === "dropped" ? { droppedAt: new Date() } : {}) } });
  }
  await db.sectionMember.create({ data: { sectionId, userId: people.ta, githubLogin: `own-ta-${RUN}`, role: "TA" } });
  for (const who of ["ana", "ben", "dropped", "left", "alum"] as const) await db.teamMember.create({ data: { teamId, userId: people[who], ...(who === "left" ? { leftAt: new Date() } : {}) } });
});
afterAll(async () => {
  await later();
  await db.cohort.delete({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: Object.values(people) } } });
  await prisma.$disconnect();
});
beforeEach(() => {
  logged = [];
  for (const way of ["error", "warn", "log", "info"] as const) vi.spyOn(console, way).mockImplementation((...parts: unknown[]) => void logged.push(inspect(parts)));
});
afterEach(async () => {
  vi.restoreAllMocks();
  expect(logged.join()).not.toMatch(/sk-|made-up/);
  await later();
});

describe("making a key", () => {
  it("gives it once, and keeps only its id and the name they gave it", async () => {
    const router = madeUpRouter();
    expect(await make(router, "ana")).toEqual({ ok: true, key: SECRET, name: "Laptop", expires: expect.stringMatching(/-05-16T04:00:00/) });
    const [row] = await rowsOf("ana");
    expect(row).toMatchObject({ name: "Laptop", kind: "CODE" });
    const log = await db.auditLog.findMany({ where: { actorId: people.ana } });
    expect(log.map(({ action }) => action).sort()).toEqual(["router_key.create_asked", "router_key.created", "router_key.given"]);
    expect(log.find(({ action }) => action === "router_key.created")).toMatchObject({ targetId: people.ana, metadata: { own: true, label: "Laptop", limits: "own" } });
    expect(JSON.stringify([row, log, await loadOwnKeys(db, people.ana, { readUse: router.use, readBackends: noBackends, readKeyUse: async () => null, canMake: true, canTurnOff: true })])).not.toContain("sk-");
    // The router puts key names in its logs, so theirs isn't in it.
    expect(JSON.stringify(router.asked)).not.toMatch(/Laptop|ana/);
  });

  it("shares the limits of the ones they have, whoever made the first", async () => {
    const router = madeUpRouter();
    expect(await createRouterKey(db, maker, { actorId: people.staff, userId: people.ana, models: ["code"], lastDay: null }, router.fetcher)).toMatchObject({ ok: true });
    const first = [...router.keys.keys()][0]!;
    for (const name of ["Laptop", "Desktop"]) expect(await make(router, "ana", name)).toMatchObject({ ok: true });
    expect(router.asked.map(({ body }) => body.shares_with)).toEqual([undefined, first, first]);
    const { own } = await loadOwnKeys(db, people.ana, { readUse: router.use, readBackends: noBackends, readKeyUse: async () => null, canMake: true, canTurnOff: true });
    expect(own.keys.map(({ name }) => name)).toEqual(["Coding", "Laptop", "Desktop"]);
    expect(own.limits).toEqual([{ names: ["Coding", "Laptop", "Desktop"], parts: [expect.objectContaining({ name: "code" })] }]);
    // One that shares can't go to someone else.
    expect(await sharedRefusal(db, { routerId: first, userId: people.ben }, router.use)).toContain("shares its limits");
    expect(await sharedRefusal(db, { routerId: first, userId: people.ana }, router.use)).toBeNull();
  });

  it("goes on using the backend of the first one, also in our record", async () => {
    const router = madeUpRouter();
    await make(router, "ana");
    const [first] = [...router.keys.keys()];
    await db.backendKey.create({ data: { backend: `anthropic:o${RUN}`, routerId: first!, userId: people.ana, fellow: true, addedAt: new Date() } });
    await make(router, "ana", "Desktop");
    expect((await db.backendKey.findMany({ where: { backend: `anthropic:o${RUN}`, removedAt: null } })).map(({ routerId }) => routerId).sort()).toEqual([...router.keys.keys()].sort());
    await db.backendKey.deleteMany({ where: { backend: `anthropic:o${RUN}` } });
  });

  it("stops at five that work, and turning one off makes room without new limits", async () => {
    const router = madeUpRouter();
    for (let i = 0; i < 5; i++) expect(await make(router, "ana", `Key ${i}`)).toMatchObject({ ok: true });
    expect(await make(router, "ana")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("5 working keys") });
    const [row] = await rowsOf("ana");
    expect(await turnOffOwnKey(db, router.routers, { userId: people.ana, id: row!.id }, router.fetcher)).toEqual({ ok: true });
    expect(await make(router, "ana", "Sixth")).toMatchObject({ ok: true });
    expect(router.asked.at(-1)!.body.shares_with).toBe(row!.routerId);
    expect(await loadNewKey(db, people.ana, null, { readUse: router.use, readLimits: async () => ({ state: "off" }), canMake: true })).toBeNull();
  });

  it("makes one for two requests at once", async () => {
    const router = madeUpRouter();
    const answers = await Promise.all([make(router, "cy", "One"), make(router, "cy", "Two"), make(router, "cy", "Three")]);
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await rowsOf("cy")).toHaveLength(1);
  });

  it("lets nobody have a second one while the router is too old for shared limits", async () => {
    const router = madeUpRouter({ sharing: false });
    expect(await make(router, "ana")).toMatchObject({ ok: true });
    expect(await make(router, "ana", "Two")).toMatchObject({ ok: false, message: expect.stringContaining("one key") });
    // Turning it off isn't a way to a new budget.
    const [row] = await rowsOf("ana");
    await turnOffOwnKey(db, router.routers, { userId: people.ana, id: row!.id }, router.fetcher);
    expect(await make(router, "ana", "Two")).toMatchObject({ ok: false, status: 409 });
    expect(router.asked.filter(({ url }) => url === maker.url)).toHaveLength(1);
  });

  it("turns a key off again that didn't get the shared limits, and doesn't show it", async () => {
    const router = madeUpRouter({ ignoresSharing: true });
    await make(router, "ana");
    const second = await make(router, "ana", "Two");
    expect(second).toMatchObject({ ok: false, status: 409 });
    expect(JSON.stringify(second)).not.toContain("sk-");
    expect([...router.keys.values()].map(({ state }) => state)).toEqual([undefined, "off"]);
    expect(await rowsOf("ana")).toHaveLength(1);
  });

  it("isn't a way around a paused key, or around a router that doesn't answer", async () => {
    const router = madeUpRouter();
    await make(router, "ana");
    const [row] = await rowsOf("ana");
    router.keys.set(row!.routerId, { ...router.keys.get(row!.routerId)!, state: "paused" });
    expect(await make(router, "ana", "Two")).toMatchObject({ ok: false, message: expect.stringContaining("paused") });
    expect(await turnOffOwnKey(db, router.routers, { userId: people.ana, id: row!.id }, router.fetcher)).toMatchObject({ ok: false, message: expect.stringContaining("paused") });
    expect(whyNoMore([row!], { state: "unavailable" }, new Date())).toContain("isn't answering");
  });

  it("says nothing about money or backends when there's no room", async () => {
    const full = await make(madeUpRouter({ status: 409 }), "ana");
    expect(full).toEqual({ ok: false, status: 409, message: "There's no room for one more key right now. Ask staff." });
    for (const status of [403, 429, 500]) {
      const refused = await make(madeUpRouter({ status }), "ben");
      expect(refused).toMatchObject({ ok: false, message: expect.any(String) });
      expect(JSON.stringify(refused)).not.toMatch(/anthropic|usd|\$|over/i);
    }
    expect(await rowsOf("ben")).toEqual([]);
  });

  it("stops after ten in a day", async () => {
    const router = madeUpRouter();
    for (let i = 0; i < 10; i++) {
      expect(await make(router, "ana", `Key ${i}`)).toMatchObject({ ok: true });
      const last = (await rowsOf("ana")).at(-1)!;
      await turnOffOwnKey(db, router.routers, { userId: people.ana, id: last.id }, router.fetcher);
    }
    expect(await make(router, "ana")).toMatchObject({ ok: false, message: expect.stringContaining("10 keys in a day") });
  });

  it("takes only a name and a kind, and for a team only the models", () => {
    const good = { name: " Laptop ", models: ["code"] };
    expect(newOwnKeySchema.parse(good).name).toBe("Laptop");
    const team = { id: "t", environment: "PRODUCTION" };
    expect(newOwnKeySchema.safeParse({ ...good, models: ["generate"], team }).success).toBe(true);
    for (const more of [{ name: "" }, { name: "x".repeat(31) }, { name: "sk-something" }, { name: "a\nb" }, { team }, { userId: "someone" }, { lastDay: null }, { shares_with: "a" }, { models: ["admin"] }, { models: [] }, { kind: "CODE" }]) expect(newOwnKeySchema.safeParse({ ...good, ...more }).success).toBe(false);
  });
});

describe("who can", () => {
  it("make a key: fellows, TAs, instructors and staff, for themselves", async () => {
    for (const who of ["ta", "staff"] as const) expect(await make(madeUpRouter(), who)).toMatchObject({ ok: true });
    for (const who of ["dropped", "alum", "partner"] as const) {
      const router = madeUpRouter();
      expect(await make(router, who)).toMatchObject({ ok: false });
      expect(router.fetcher).not.toHaveBeenCalled();
      expect(await hasOwnKeys(db, people[who])).toBe(false);
    }
    expect(await hasOwnKeys(db, people.cy)).toBe(true);
  });

  it("make one for a team: only whoever is on it now", async () => {
    const router = madeUpRouter();
    expect(await make(router, "ana", "Vercel", "PRODUCTION")).toMatchObject({ ok: true, expires: null });
    expect(await make(router, "ben", "Preview", "STAGING")).toMatchObject({ ok: true });
    expect(router.asked[1]!.body.shares_with).toBe([...router.keys.keys()][0]);
    const calls = router.fetcher.mock.calls.length;
    for (const who of ["cy", "left", "dropped", "alum", "ta", "staff"] as const) {
      expect(await make(router, who, "Mine", "STAGING")).toMatchObject({ ok: false });
      expect(await loadNewKey(db, people[who], teamId, { readUse: router.use, readLimits: async () => ({ state: "off" }), canMake: true })).toBeNull();
    }
    expect(router.fetcher.mock.calls).toHaveLength(calls);
    expect(await db.routerKey.findMany({ where: { teamId }, orderBy: { createdAt: "asc" }, select: { name: true, environment: true, userId: true } })).toEqual([{ name: "Vercel", environment: "PRODUCTION", userId: null }, { name: "Preview", environment: "STAGING", userId: null }]);
  });

  it("make none for a team without a project, and keep the ones it has", async () => {
    const router = madeUpRouter();
    await make(router, "ana", "Vercel", "PRODUCTION");
    const calls = router.fetcher.mock.calls.length;
    await db.team.update({ where: { id: teamId }, data: { noProject: true } });
    try {
      expect(await make(router, "ben", "Preview", "STAGING")).toEqual({ ok: false, status: 409, message: TEAM_WITHOUT_PROJECT });
      expect(router.fetcher.mock.calls).toHaveLength(calls);
      expect(await loadNewKey(db, people.ben, teamId, { readUse: router.use, readLimits: async () => ({ state: "off" }), canMake: true })).toBeNull();
      const { teams } = await loadOwnKeys(db, people.ben, { readUse: router.use, readBackends: noBackends, readKeyUse: async () => null, canMake: true, canTurnOff: true });
      expect(teams).toMatchObject([{ whyNot: TEAM_WITHOUT_PROJECT, keys: [{ name: "Vercel", canTurnOff: true }] }]);
    } finally {
      await db.team.update({ where: { id: teamId }, data: { noProject: false } });
    }
  });

  it("gets no team key when they leave the team while it's being made", async () => {
    const router = madeUpRouter();
    const slow = vi.fn<typeof fetch>(async (...args) => {
      if (String(args[0]) === maker.url) await db.teamMember.updateMany({ where: { teamId, userId: people.ben }, data: { leftAt: new Date() } });
      return router.fetcher(...args);
    });
    const result = await createOwnKey(db, router.routers, { userId: people.ben, name: "Late", models: ["generate"], team: { id: teamId, environment: "STAGING" } }, slow);
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect([...router.keys.values()].map(({ state }) => state)).toEqual(["off"]);
    expect(await db.routerKey.count({ where: { teamId } })).toBe(0);
    await db.teamMember.updateMany({ where: { teamId, userId: people.ben }, data: { leftAt: null } });
  });

  it("see and turn off a key: its owner, and for a team's whoever is on it now", async () => {
    const router = madeUpRouter();
    await make(router, "ana");
    await make(router, "ana", "Vercel", "PRODUCTION");
    const [[mine], [ours]] = await Promise.all([rowsOf("ana"), db.routerKey.findMany({ where: { teamId } })]);
    const asked = router.fetcher.mock.calls.length;
    for (const who of ["ben", "cy", "ta", "staff"] as const) expect(await turnOffOwnKey(db, router.routers, { userId: people[who], id: mine!.id }, router.fetcher)).toMatchObject({ ok: false, status: 404 });
    for (const who of ["cy", "left", "dropped", "ta", "staff"] as const) expect(await turnOffOwnKey(db, router.routers, { userId: people[who], id: ours!.id }, router.fetcher)).toMatchObject({ ok: false, status: 404 });
    expect(router.fetcher.mock.calls).toHaveLength(asked);
    const load = (who: Who) => loadOwnKeys(db, people[who], { readUse: router.use, readBackends: noBackends, readKeyUse: async () => ({ requests: 1, tokens: 2, lastDay: "2027-03-01" }), canMake: true, canTurnOff: true });
    const ben = await load("ben");
    expect([ben.own.keys, ben.teams.map(({ keys }) => keys.map(({ name }) => name))]).toEqual([[], [["Vercel"]]]);
    // Never the router's ids or its names for them.
    expect(JSON.stringify(ben)).not.toContain(ours!.routerId);
    for (const who of ["left", "dropped", "cy"] as const) expect((await load(who)).teams).toEqual([]);
    // The page about AI help has the same limits, for the same people.
    expect((await loadTeamLimits(db, people.ben, router.use)).map(({ id, limits }) => [id, limits.map(({ names }) => names)])).toEqual([[teamId, [["Vercel"]]]]);
    for (const who of ["left", "dropped", "cy"] as const) expect(await loadTeamLimits(db, people[who], router.use)).toEqual([]);
    expect(await turnOffOwnKey(db, router.routers, { userId: people.ben, id: ours!.id }, router.fetcher)).toEqual({ ok: true });
    expect(await db.auditLog.findFirst({ where: { action: "router_key.turned_off", targetId: ours!.routerId } })).toMatchObject({ actorId: people.ben });
    expect(router.asked.at(-1)!.token).toBe(`Bearer ${stopper.token}`);
  });

  it("can still turn one off while making new ones is switched off", async () => {
    const router = madeUpRouter();
    await make(router, "ana");
    const load = (canTurnOff: boolean) => loadOwnKeys(db, people.ana, { readUse: router.use, readBackends: noBackends, readKeyUse: async () => null, canMake: false, canTurnOff });
    expect((await load(true)).own).toMatchObject({ keys: [{ canTurnOff: true }], whyNot: "Making keys isn't set up here yet." });
    expect((await load(false)).own.keys).toMatchObject([{ canTurnOff: false }]);
  });
});

describe("what staff do with keys", () => {
  const give = (router: ReturnType<typeof madeUpRouter>, who: Who, { fetcher = router.fetcher, ...others }: { fetcher?: typeof fetch; stopper?: null } = {}) => createStaffKey(db, { ...router.routers, ...others }, { actorId: people.staff, userId: people[who], models: ["code"], lastDay: null }, fetcher);

  it("a new key shares the limits of the ones that person has", async () => {
    const router = madeUpRouter();
    await make(router, "ana");
    expect(await give(router, "ana")).toMatchObject({ ok: true, linked: true });
    expect(router.asked.map(({ body }) => body.shares_with)).toEqual([undefined, [...router.keys.keys()][0]]);
  });

  it("one that didn't get the shared limits is turned off again, and nobody sees it", async () => {
    const router = madeUpRouter({ ignoresSharing: true });
    expect(await give(router, "ana")).toMatchObject({ ok: true, linked: true });
    const second = await give(router, "ana");
    expect(second).toMatchObject({ ok: false, status: 502, message: expect.stringContaining("turned it off again") });
    expect(JSON.stringify(second)).not.toContain("sk-");
    expect([...router.keys.values()].map(({ state }) => state)).toEqual([undefined, "off"]);
    expect(await rowsOf("ana")).toHaveLength(1);
  });

  it("says which key to turn off when we couldn't", async () => {
    const router = madeUpRouter({ ignoresSharing: true });
    await give(router, "ben");
    const second = await give(router, "ben", { stopper: null });
    expect(second).toMatchObject({ ok: false, status: 502, message: expect.stringContaining(String(router.asked.at(-1)!.body.name)) });
    expect(JSON.stringify(second)).not.toContain("sk-");
    expect(await rowsOf("ben")).toHaveLength(1);
  });

  it("there's one key when someone makes their own at the same time", async () => {
    const router = madeUpRouter();
    const staff: Awaited<ReturnType<typeof give>>[] = [];
    // Staff ask while the router is still making theirs.
    const slow = vi.fn<typeof fetch>(async (...args) => {
      staff.push(await give(router, "cy"));
      return router.fetcher(...args);
    });
    expect(await createOwnKey(db, router.routers, { userId: people.cy, name: "Mine", models: ["code"] }, slow)).toMatchObject({ ok: true });
    expect(staff).toEqual([{ ok: false, status: 409, message: expect.stringContaining("being made right now") }]);
    expect(router.keys.size).toBe(1);
    expect(await rowsOf("cy")).toHaveLength(1);
  });

  it("a key stays where it is while the router doesn't say if it shares its limits", async () => {
    const router = madeUpRouter();
    await make(router, "ana");
    const [{ routerId } = { routerId: "" }] = await rowsOf("ana");
    const ask = (use: CodeUse, userId: string | null = people.ben) => sharedRefusal(db, { routerId, userId }, async () => use);
    const without: CodeUse = { state: "ok", sharing: true, keys: [], models: [] };
    for (const use of [{ state: "unavailable" }, without] satisfies CodeUse[]) {
      expect(await ask(use)).toContain("didn't say");
      expect(await ask(use, people.ana)).toBeNull();
    }
    // One that the router doesn't have anymore can only be taken off its owner.
    expect(await ask({ state: "unavailable" }, null)).toContain("didn't say");
    expect(await ask(without, null)).toBeNull();
    // The only one with its limits can go, and an older router has no shared ones.
    for (const use of [await router.use(), { state: "ok", keys: [], models: [] }, { state: "off" }] satisfies CodeUse[]) expect(await ask(use)).toBeNull();
  });
});

describe("a key of staff with limits of its own", () => {
  const ownOne = (router: ReturnType<typeof madeUpRouter>, who: Who, name: string, limits: Record<string, number> = {}, models: ModelName[] = ["code"]) => createOwnKey(db, router.routers, { userId: people[who], name, models, limits, note: "For trying things" }, router.fetcher);
  const giveRoles = (staffRoles: ("ADMIN" | "WEB_DEV")[]) => db.staffAccess.upsert({ where: { userId: people.staff }, update: { staffRoles }, create: { userId: people.staff, staffRoles } });
  const readLimits = async () => ({ state: "ok" as const, limits: [{ name: "claude_month" as const, value: null, standard: null, set: false, max: 100, unit: "usd" as const, period: "month" as const }] });
  const page = (router: ReturnType<typeof madeUpRouter>, who: Who) => loadNewKey(db, people[who], null, { readUse: router.use, readLimits, canMake: true });
  afterEach(() => db.staffAccess.deleteMany({ where: { userId: people.staff } }));

  it("doesn't share, and gets its amounts before anyone has it", async () => {
    await giveRoles(["ADMIN"]);
    // Also with a router that can't share limits.
    const router = madeUpRouter({ sharing: false });
    expect(await make(router, "staff")).toMatchObject({ ok: true });
    expect(await make(router, "staff", "Second")).toMatchObject({ ok: false, status: 409 });
    expect(await page(router, "staff")).toMatchObject({ canShare: false, own: { others: true, limits: [{ name: "claude_month" }] } });
    expect(await ownOne(router, "staff", "Second")).toMatchObject({ ok: true });
    expect(await ownOne(router, "staff", "Third", { code: 20 })).toMatchObject({ ok: true });
    expect(router.asked.some(({ body }) => "shares_with" in body)).toBe(false);
    const last = router.asked.at(-1)!;
    expect(last).toMatchObject({ body: { limits: { code: 20 } }, token: "Bearer made-up-limits" });
    expect(last.url).toContain(`/${[...router.keys.keys()].at(-1)}/limits`);
    const { own } = await loadOwnKeys(db, people.staff, { readUse: router.use, readBackends: noBackends, readKeyUse: async () => null, canMake: true, canTurnOff: true });
    expect(own.limits.map(({ names }) => names)).toEqual([["Laptop"], ["Second"], ["Third"]]);
    expect(own).toMatchObject({ whyNot: null, ownLimits: true });
    expect((await db.auditLog.findMany({ where: { actorId: people.staff, action: "router_key.limits_change_asked" } })).map(({ note }) => note)).toEqual(["For trying things"]);
  });

  it("goes off again when the router doesn't take the amounts", async () => {
    await giveRoles(["ADMIN"]);
    for (const [limits, says] of [[409, "Try lower ones."], [400, "didn't take one"], [500, "couldn't set"]] as const) {
      const router = madeUpRouter({ limits });
      const result = await ownOne(router, "staff", "Big", { code: 90 });
      expect(result).toMatchObject({ ok: false, message: expect.stringContaining(says) });
      expect([...router.keys.values()].map(({ state }) => state)).toEqual(["off"]);
      await later();
    }
  });

  it("is only for staff, and the amounts for whoever sets the limits of staff", async () => {
    const router = madeUpRouter();
    for (const who of ["ana", "ta"] as const) {
      expect(await ownOne(router, who, "Laptop")).toMatchObject({ ok: false, status: 403 });
      expect(await page(router, who)).toMatchObject({ own: null });
    }
    expect(await ownOne(router, "staff", "Laptop", { code: 1 })).toMatchObject({ ok: false, status: 403, message: expect.stringContaining("staff roles") });
    expect(router.asked).toEqual([]);
    expect(await page(router, "staff")).toEqual({ team: null, may: expect.arrayContaining(["code", "speak"]), mixes: false, canShare: true, own: { others: false, limits: null } });
    expect(await ownOne(router, "staff", "Laptop")).toMatchObject({ ok: true });
    await giveRoles(["ADMIN"]);
    expect(await ownOne(router, "staff", "Wrong kind", { generate: 1 })).toMatchObject({ ok: false, status: 422 });
  });

  it("stops at five that work, and at a paused one", async () => {
    const router = madeUpRouter();
    for (let i = 0; i < 5; i++) expect(await ownOne(router, "staff", `Key ${i}`)).toMatchObject({ ok: true });
    expect(await ownOne(router, "staff", "Six")).toMatchObject({ ok: false, message: expect.stringContaining("5 working keys") });
    const [id, first] = [...router.keys][0]!;
    router.keys.set(id, { ...first, state: "paused" });
    expect(await ownOne(router, "staff", "Six")).toMatchObject({ ok: false, message: expect.stringContaining("paused") });
  });

  const turnOff = async (router: ReturnType<typeof madeUpRouter>, id: string) => expect(await turnOffOwnKey(db, router.routers, { userId: people.staff, id }, router.fetcher)).toEqual({ ok: true });
  it("comes at most five times in a month without the permission for amounts, also with some turned off", async () => {
    const router = madeUpRouter();
    for (let i = 0; i < 5; i++) {
      expect(await ownOne(router, "staff", `Key ${i}`)).toMatchObject({ ok: true });
      await turnOff(router, (await rowsOf("staff")).at(-1)!.id);
    }
    const sixth = { ok: false, status: 409, message: expect.stringContaining("5 keys with limits of their own this month") };
    expect(await ownOne(router, "staff", "Sixth")).toMatchObject(sixth);
    // One that shares has no new limits, so that's still fine.
    expect(await page(router, "staff")).toEqual({ team: null, may: expect.arrayContaining(["code", "speak"]), mixes: false, canShare: true, own: null });
    expect(await make(router, "staff", "Shared")).toMatchObject({ ok: true });
    expect(await ownOne(router, "staff", "Sixth")).toMatchObject(sixth);
    await giveRoles(["ADMIN"]);
    expect(await ownOne(router, "staff", "Sixth")).toMatchObject({ ok: true });
  });

  it("counts keys of an earlier month that work or were used in this one", async () => {
    const router = madeUpRouter();
    for (let i = 0; i < 5; i++) expect(await ownOne(router, "staff", `Key ${i}`)).toMatchObject({ ok: true });
    await db.routerKey.updateMany({ where: { userId: people.staff }, data: { createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) } });
    const rows = await rowsOf("staff");
    for (const { id } of rows) await turnOff(router, id);
    expect(await ownOne(router, "staff", "Sixth")).toMatchObject({ ok: false, status: 409 });
    const old = rows[0]!.routerId;
    const { parts = [], ...rest } = router.keys.get(old)!;
    router.keys.set(old, rest);
    expect(await ownOne(router, "staff", "Sixth")).toMatchObject({ ok: false, status: 409 });
    // Nobody used that one this month.
    router.keys.set(old, { ...rest, parts: parts.map((part) => ({ ...part, used: 0 })) });
    expect(await ownOne(router, "staff", "Sixth")).toMatchObject({ ok: true });
  });

  it("starts with the lowest limit that staff set on one of their keys", async () => {
    const lowered = async (router: ReturnType<typeof madeUpRouter>, limit: number) => {
      expect(await make(router, "staff")).toMatchObject({ ok: true });
      const [id, key] = [...router.keys][0]!;
      router.keys.set(id, { ...key, parts: [{ name: "code", used: 1, limit, unit: "usd", period: "month", own: true }] });
    };
    const router = madeUpRouter();
    await lowered(router, 1);
    // Also when that key is off by now.
    await turnOff(router, (await rowsOf("staff"))[0]!.id);
    expect(await ownOne(router, "staff", "Second")).toMatchObject({ ok: true });
    expect(router.asked.at(-1)).toMatchObject({ url: expect.stringContaining(`/${[...router.keys.keys()].at(-1)}/limits`), body: { limits: { code: 1 } } });
    // It has nothing to do with a key for the models.
    const saved = () => router.asked.filter(({ body }) => "limits" in body).length;
    expect(await ownOne(router, "staff", "Models", {}, ["generate"])).toMatchObject({ ok: true });
    expect(saved()).toBe(1);
    await later();

    // A higher one doesn't come along, and whoever sets amounts isn't held to a lower one.
    const higher = madeUpRouter();
    await lowered(higher, 50);
    expect(await ownOne(higher, "staff", "Second")).toMatchObject({ ok: true });
    expect(higher.asked.some(({ body }) => "limits" in body)).toBe(false);
    await later();

    // Without the limits for every key, or when it can't be set, there's no new key.
    const silent = madeUpRouter({ general: null });
    await lowered(silent, 1);
    expect(await ownOne(silent, "staff", "Second")).toMatchObject({ ok: false, status: 503 });
    expect(silent.keys.size).toBe(1);
    await later();
    const refuses = madeUpRouter({ limits: 500 });
    await lowered(refuses, 1);
    expect(await ownOne(refuses, "staff", "Second")).toMatchObject({ ok: false });
    expect([...refuses.keys.values()].map(({ state }) => state)).toEqual([undefined, "off"]);
  });

  it("isn't made while the router leaves out the limits of a key they have", async () => {
    const general: [string, number][] = [["code", 3], ["claude", 3], ["claude_month", 9], ["generate", 3]];
    const claude = { name: "claude", used: 0, limit: 3, unit: "usd", period: "hour" } as const;
    const unknown = { ok: false, status: 503, message: expect.stringContaining("didn't say what the limits") };
    const router = madeUpRouter({ general });
    expect(await make(router, "staff")).toMatchObject({ ok: true });
    const [id, key] = [...router.keys][0]!;
    const { parts, ...bare } = key;
    router.keys.set(id, bare);
    expect(await ownOne(router, "staff", "Second")).toMatchObject(unknown);
    router.keys.delete(id);
    expect(await ownOne(router, "staff", "Second")).toMatchObject(unknown);
    // A key that counts as Claude Code can be for other models too, so one for those has to wait as well.
    expect(await ownOne(router, "staff", "Models", {}, ["generate"])).toMatchObject(unknown);
    router.keys.set(id, { ...bare, scopes: ["code", "generate"] });
    expect(await ownOne(router, "staff", "Models", {}, ["generate"])).toMatchObject(unknown);
    // One for Claude Code alone has nothing to do with it, and with the numbers there's one again.
    router.keys.set(id, bare);
    expect(await ownOne(router, "staff", "Models", {}, ["generate"])).toMatchObject({ ok: true });
    router.keys.set(id, { ...bare, parts });
    expect(await ownOne(router, "staff", "Second")).toMatchObject({ ok: true });

    // The monthly one for Claude is only missing in a router that doesn't have it.
    const [models, theirs] = [...router.keys].find(([, { scopes }]) => scopes[0] === "generate")!;
    router.keys.set(models, { ...theirs, parts: [...theirs.parts!, claude] });
    expect(await ownOne(router, "staff", "Third", {}, ["generate"])).toMatchObject(unknown);
    router.keys.set(models, { ...theirs, parts: [...theirs.parts!, claude, { ...claude, name: "claude_month", limit: 9, period: "month" }] });
    expect(await ownOne(router, "staff", "Third", {}, ["generate"])).toMatchObject({ ok: true });
  });

  it("goes off again when it's someone else's, or they may not set limits anymore, by the time it has them", async () => {
    const changes = { moved: () => db.routerKey.updateMany({ where: { userId: people.staff }, data: { userId: people.ana } }), role: () => db.staffAccess.deleteMany({ where: { userId: people.staff } }) };
    for (const change of Object.values(changes)) {
      await giveRoles(["ADMIN"]);
      const router = madeUpRouter();
      const slow: typeof fetch = async (input, init) => {
        const answer = await router.fetcher(input, init);
        if (String(input).endsWith("/limits")) await change();
        return answer;
      };
      expect(await createOwnKey(db, router.routers, { userId: people.staff, name: "Big", models: ["code"], limits: { code: 20 }, note: "For trying things" }, slow)).toMatchObject({ ok: false, status: 409 });
      expect([...router.keys.values()].map(({ state }) => state)).toEqual(["off"]);
      await later();
    }
  });

  it("needs a note for its amounts, and isn't for a team", () => {
    const key = { name: "Laptop", models: ["code"] };
    expect(newOwnKeySchema.safeParse({ ...key, limits: {} }).success).toBe(true);
    expect(newOwnKeySchema.safeParse({ ...key, limits: { code: 5 } }).error?.issues[0]).toMatchObject({ path: ["note"] });
    expect(newOwnKeySchema.safeParse({ ...key, limits: { code: 5 }, note: "For trying things" }).success).toBe(true);
    for (const limits of [{ code: -1 }, { batch: 1 }, { code: null }]) expect(newOwnKeySchema.safeParse({ ...key, limits, note: "For trying things" }).success).toBe(false);
    expect(newOwnKeySchema.safeParse({ name: "Site", models: ["generate"], team: { id: "t", environment: "STAGING" }, limits: {} }).success).toBe(false);
  });
});
