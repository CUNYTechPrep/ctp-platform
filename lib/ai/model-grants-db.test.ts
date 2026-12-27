import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import type { Who } from "../permissions";
import type { CodeUse } from "./code-use";
import { createStaffKey } from "./create-router-key";
import { canMix, changeModels, modelsOf } from "./model-grants";
import type { ModelName } from "./models";
import { createOwnKey } from "./own-keys";

const db = new PrismaClient({ adapter: createAdapter(process.env.DATABASE_URL!) }) as unknown as Db;
const RUN = `grants-${randomUUID().slice(0, 8)}`;
const people = { admin: `${RUN}-admin`, ana: `${RUN}-ana`, ben: `${RUN}-ben`, wes: `${RUN}-wes` };
type Name = keyof typeof people;
const ADMIN: Who = { roles: ["STAFF"], staffRoles: ["ADMIN", "WEB_DEV", "DATA_SCIENCE"], extraPermissions: [] };
const PROGRAM: Who = { roles: ["STAFF"], staffRoles: ["PROGRAM"], extraPermissions: [] };
const router = { url: "https://router.example/admin/keys", token: "made-up" };
let teamId = "";
let cohortId = "";

/** The keys the made-up router has, by id, and what it was asked. */
let keys: Record<string, { can: string[]; state?: "paused" | "off" }> = {};
let asked: string[] = [];
let status = 200;
const fetcher = vi.fn<typeof fetch>(async (input, init) => {
  const url = new URL(String(input));
  asked.push(`${url.pathname}${url.search}`);
  if (status !== 200) return new Response("{}", { status });
  const { scopes } = JSON.parse(String(init?.body ?? "{}")) as { scopes: string[] };
  const id = /keys\/([^/]+)\/scopes$/.exec(url.pathname)?.[1];
  if (!id) return Response.json({ id: `${RUN}-new`, key: "sk-made-up-secret", scopes }, { status: 201 });
  if (!keys[id]) return new Response("{}", { status: 404 });
  const check = url.searchParams.has("check");
  if (!check) keys[id].can = scopes;
  return Response.json({ id, scopes, warnings: [], ...(check ? { check: true } : {}) });
});
const readUse = async (): Promise<CodeUse> => {
  const all = Object.entries(keys).map(([id, key]) => ({ id, name: id, ...key, can: [...key.can] }));
  return { state: "ok", sharing: true, keys: all.filter(({ can }) => can.includes("code")).map((key) => ({ ...key, used: 0, limit: 5 })), models: all.filter(({ can }) => !can.includes("code")) };
};
const change = (names: Name[], give: ModelName[], take: ModelName[], { who = ADMIN, check = false, use = readUse, through = router as typeof router | null } = {}) =>
  changeModels(db, through, { userIds: names.map((name) => people[name]) }, { actorId: people.admin, who, give, take, check }, use, fetcher);
const addKey = async (name: Name, id: string, can: string[]) => {
  const routerId = `${RUN}-${id}`;
  keys[routerId] = { can };
  await db.routerKey.create({ data: { routerId, kind: can.includes("code") ? "CODE" : "MODELS", userId: people[name] } });
  return routerId;
};
const log = async () => (await db.auditLog.findMany({ where: { actorId: people.admin }, orderBy: { createdAt: "asc" } })).map(({ action, metadata }) => [action, metadata]);

beforeAll(async () => {
  for (const [name, id] of Object.entries(people)) await db.user.create({ data: { id, name, email: `${id}@example.test`, role: ["admin", "wes"].includes(name) ? "STAFF" : "FELLOW", status: "ACTIVE" } });
  cohortId = (await db.cohort.create({ data: { slug: RUN, name: RUN }, select: { id: true } })).id;
  const semesterId = (await db.semester.create({ data: { cohortId, slug: RUN, term: "SPRING", startsOn: new Date() }, select: { id: true } })).id;
  teamId = (await db.team.create({ data: { cohortId, semesterId, track: "WEB_DEV", name: "Owls" } })).id;
});
beforeEach(async () => {
  await db.routerKey.deleteMany({ where: { OR: [{ userId: { in: Object.values(people) } }, { teamId }] } });
  await db.modelGrant.deleteMany({ where: { OR: [{ userId: { in: Object.values(people) } }, { teamId }] } });
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(people) } } });
  [keys, asked, status] = [{}, [], 200];
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(people) } } });
  await db.cohort.delete({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: Object.values(people) } } });
  await db.$disconnect();
});

describe("what someone may use", () => {
  it("starts with coding and text, with everything for staff, and never coding for a team", async () => {
    expect(await modelsOf(db, { userId: people.ana })).toEqual(["code", "generate", "summarize"]);
    expect(await modelsOf(db, { userId: people.wes })).toContain("speak");
    expect(await modelsOf(db, { teamId })).toEqual(["generate", "summarize"]);
    expect(await modelsOf(db, { userId: "nobody" })).toEqual([]);
  });

  it("changes one model and leaves the rest, for each of them", async () => {
    await change(["ana"], ["image"], []);
    expect(await change(["ana", "ben"], ["speak"], ["summarize"])).toMatchObject({ ok: true, people: [{ name: "ana", skip: null }, { name: "ben", skip: null }] });
    expect(await modelsOf(db, { userId: people.ana })).toEqual(["code", "generate", "image", "speak"]);
    expect(await modelsOf(db, { userId: people.ben })).toEqual(["code", "generate", "speak"]);
    expect(await log()).toContainEqual(["router_key.grant_changed", { give: ["speak"], take: ["summarize"] }]);
    expect(asked).toEqual([]);
  });

  it("isn't for staff who don't handle their keys, who don't read what it is either", async () => {
    const result = await change(["ana"], ["speak"], [], { who: PROGRAM });
    expect(result).toMatchObject({ people: [{ now: null, skip: expect.any(String) }] });
    expect(await db.modelGrant.count({ where: { userId: people.ana } })).toBe(0);
    expect(await changeModels(db, router, { teamIds: [teamId] }, { actorId: people.admin, who: PROGRAM, give: ["speak"], take: [], check: false }, readUse, fetcher)).toMatchObject({ people: [{ now: null, skip: expect.any(String) }] });
  });

  it("is for a team too, without Claude Code", async () => {
    const forTeam = (give: ModelName[]) => changeModels(db, router, { teamIds: [teamId] }, { actorId: people.admin, who: ADMIN, give, take: [], check: false }, readUse, fetcher);
    expect(await forTeam(["code"])).toMatchObject({ ok: false, status: 422 });
    expect(await forTeam(["speak"])).toMatchObject({ ok: true, people: [{ skip: null }] });
    expect(await modelsOf(db, { teamId })).toEqual(["generate", "summarize", "speak"]);
  });
});

describe("taking a model away", () => {
  it("takes it off the keys that work or are paused, and only that", async () => {
    const [both, paused, off, other] = [await addKey("ana", "both", ["code", "generate", "speak"]), await addKey("ana", "paused", ["generate"]), await addKey("ana", "off", ["generate"]), await addKey("ana", "other", ["speak"])];
    keys[paused]!.state = "paused";
    keys[off]!.state = "off";
    expect(await change(["ana"], [], ["generate"], { check: true })).toMatchObject({ ok: true, people: [{ skip: null, now: "Claude Code, Text, and Summaries" }] });
    expect(keys[both]!.can).toContain("generate");
    expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
    expect(await change(["ana"], [], ["generate"])).toMatchObject({ ok: true, people: [{ skip: null }] });
    expect([keys[both]!.can, keys[paused]!.can, keys[off]!.can, keys[other]!.can]).toEqual([["code", "speak"], [], ["generate"], ["speak"]]);
    expect(await modelsOf(db, { userId: people.ana })).toEqual(["code", "summarize"]);
  });

  it("works for what only a key from before has", async () => {
    const id = await addKey("ana", "old", ["generate", "speak"]);
    expect(await change(["ana"], [], ["speak"])).toMatchObject({ people: [{ skip: null }] });
    expect(keys[id]!.can).toEqual(["generate"]);
    expect(await change(["ana"], [], ["speak"])).toMatchObject({ people: [{ skip: "It's like that already." }] });
  });

  it("changes nothing that we save when the router doesn't do it", async () => {
    await addKey("ana", "a", ["generate"]);
    for (const code of [403, 404, 409, 500]) {
      status = code;
      expect(await change(["ana"], [], ["generate"])).toMatchObject({ people: [{ skip: expect.stringContaining("Nothing changed for them") }] });
      expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
    }
    status = 200;
    expect(await change(["ana"], [], ["generate"], { through: null })).toMatchObject({ people: [{ skip: expect.stringContaining("Turn that key off first") }] });
    expect(await change(["ana"], [], ["generate"], { use: async () => ({ state: "unavailable" }) })).toMatchObject({ people: [{ skip: expect.stringContaining("didn't say") }] });
    keys = {};
    expect(await change(["ana"], [], ["generate"])).toMatchObject({ people: [{ skip: expect.stringContaining("very new") }] });
    expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
  });

  it("waits for a key that's being made", async () => {
    await db.auditLog.create({ data: { actorId: people.admin, action: "router_key.create_asked", targetType: "user", targetId: people.ana, metadata: {} } });
    expect(await change(["ana"], [], ["summarize"])).toMatchObject({ people: [{ skip: expect.stringContaining("being made") }] });
    expect(await modelsOf(db, { userId: people.ana })).toContain("summarize");
  });
});

describe("a new key", () => {
  const own = (models: ModelName[], mixes = false) => createOwnKey(db, { maker: router, stopper: router, readUse, readMix: async () => mixes }, { userId: people.ana, name: "Laptop", models }, fetcher);

  it("is only for what they may use, also when staff make it", async () => {
    expect(await own(["speak"])).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("can't use Speech") });
    expect(await createStaffKey(db, { maker: router, stopper: router, readUse }, { actorId: people.admin, userId: people.ana, models: ["speak"], lastDay: null }, fetcher)).toMatchObject({ ok: false, status: 409 });
    expect(asked).toEqual([]);
    await change(["ana"], ["speak"], []);
    expect(await own(["generate", "speak"])).toMatchObject({ ok: true });
  });

  it("is for Claude Code and more only on a router that can do that", async () => {
    expect(await own(["code", "generate"])).toMatchObject({ ok: false, message: expect.stringContaining("Make two") });
    expect(asked).toEqual([]);
    expect(await own(["code", "generate"], true)).toMatchObject({ ok: true });
  });

  it("asks the router once a minute if it can", async () => {
    const [yes, no] = [vi.fn<typeof fetch>(async () => Response.json({ models: [] })), vi.fn<typeof fetch>(async () => new Response("{}", { status: 404 }))];
    const at = (host: string) => ({ url: `https://${host}.example/admin/keys`, token: "made-up" });
    expect([await canMix(at("new"), yes), await canMix(at("new"), yes), await canMix(at("old"), no), await canMix(null, yes)]).toEqual([true, true, false, false]);
    expect(yes).toHaveBeenCalledTimes(1);
  });
});
