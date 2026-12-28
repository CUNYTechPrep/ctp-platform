import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import type { Who } from "../permissions";
import type { CodeUse } from "./code-use";
import { createStaffKey } from "./create-router-key";
import { readCodeUse } from "./classroom-router-usage";
import { claimModels } from "./model-claim";
import { canMix, changeModels, linkNotice, modelsOf } from "./model-grants";
import type { ModelName } from "./models";
import { createOwnKey } from "./own-keys";
import { linkKey } from "./router-keys";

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
/** Runs before the router answers a change. */
let meanwhile: (() => Promise<unknown>) | null = null;
const fetcher = vi.fn<typeof fetch>(async (input, init) => {
  const url = new URL(String(input));
  asked.push(`${url.pathname}${url.search}`);
  if (status !== 200) return new Response("{}", { status });
  const { scopes } = JSON.parse(String(init?.body ?? "{}")) as { scopes: string[] };
  const id = /keys\/([^/]+)\/scopes$/.exec(url.pathname)?.[1];
  if (!id) return Response.json({ id: `${RUN}-new`, key: "sk-made-up-secret", scopes }, { status: 201 });
  if (!keys[id]) return new Response("{}", { status: 404 });
  await meanwhile?.();
  const check = url.searchParams.has("check");
  if (!check) keys[id].can = scopes;
  return Response.json({ id, scopes, warnings: [], ...(check ? { check: true } : {}) });
});
const readUse = async (): Promise<CodeUse> => {
  const all = Object.entries(keys).map(([id, key]) => ({ id, name: id, ...key, can: [...key.can] }));
  return { state: "ok", sharing: true, listed: Object.keys(keys), keys: all.filter(({ can }) => can.includes("code")).map((key) => ({ ...key, used: 0, limit: 5 })), models: all.filter(({ can }) => !can.includes("code")) };
};
const change = (names: Name[], give: ModelName[], take: ModelName[], { who = ADMIN, check = false, use = readUse, through = router as typeof router | null, patience = undefined as number | undefined } = {}) =>
  changeModels(db, through, { userIds: names.map((name) => people[name]) }, { actorId: people.admin, who, give, take, check, patience }, use, fetcher);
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
/** What the one who changes them may do, as it's stored. */
const adminIs = (staffRoles: Who["staffRoles"]) => db.staffAccess.upsert({ where: { userId: people.admin }, create: { userId: people.admin, staffRoles: [...staffRoles] }, update: { staffRoles: [...staffRoles] } });
beforeEach(async () => {
  await adminIs(ADMIN.staffRoles);
  await db.routerKey.deleteMany({ where: { OR: [{ userId: { in: Object.values(people) } }, { teamId }] } });
  await db.modelGrant.deleteMany({ where: { OR: [{ userId: { in: Object.values(people) } }, { teamId }] } });
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(people) } } });
  await db.modelChange.deleteMany({ where: { owner: { contains: RUN } } });
  [keys, asked, status, meanwhile] = [{}, [], 200, null];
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

  it("makes a key without Claude Code one that a team can have", async () => {
    const [mixed, second] = [await addKey("ana", "mixed", ["code", "generate"]), await addKey("ana", "second", ["code", "generate"])];
    const kinds = async () => Object.fromEntries((await db.routerKey.findMany({ where: { userId: people.ana } })).map(({ routerId, kind }) => [routerId, kind]));
    // The router stops after the first one, which changed.
    meanwhile = async () => void (status = 500);
    expect(await change(["ana"], [], ["code"])).toMatchObject({ people: [{ skip: expect.stringContaining("1 of their keys changed") }] });
    expect(Object.values(await kinds()).sort()).toEqual(["CODE", "MODELS"]);
    await db.modelChange.deleteMany({ where: { owner: { contains: RUN } } });
    // The second one arrives there without an answer for us.
    keys[mixed]!.can = keys[second]!.can = ["generate"];
    [status, meanwhile] = [200, null];
    expect(await change(["ana"], [], ["code"])).toMatchObject({ people: [{ skip: null }] });
    expect(await kinds()).toEqual({ [mixed]: "MODELS", [second]: "MODELS" });
    expect(await linkKey(db, { actorId: people.admin, routerId: mixed, kind: "MODELS", userId: null, team: { id: teamId, environment: "STAGING" } })).toEqual({ ok: true });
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
      // Without a clear answer it can still arrive, so the next change has to wait for a minute.
      expect(await db.modelChange.count({ where: { owner: `user:${people.ana}` } })).toBe(code === 500 ? 1 : 0);
    }
    expect(await change(["ana"], [], ["generate"], { patience: 0 })).toMatchObject({ people: [{ skip: expect.stringContaining("Someone else") }] });
    await db.modelChange.deleteMany({ where: { owner: `user:${people.ana}` } });
    status = 200;
    expect(await change(["ana"], [], ["generate"], { through: null })).toMatchObject({ people: [{ skip: expect.stringContaining("Turn that key off first") }] });
    expect(await change(["ana"], [], ["generate"], { use: async () => ({ state: "unavailable" }) })).toMatchObject({ people: [{ skip: expect.stringContaining("didn't say") }] });
    keys = {};
    expect(await change(["ana"], [], ["generate"])).toMatchObject({ people: [{ skip: expect.stringContaining("very new") }] });
    expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
  });

  it("doesn't take a key that the router lists without its details for one that's gone", async () => {
    const [models, code] = [await addKey("ana", "bare", ["generate"]), await addKey("ana", "code", ["code", "generate"])];
    await db.routerKey.updateMany({ where: { userId: people.ana }, data: { createdAt: new Date(Date.now() - 3_600_000) } });
    const says = (list: object[]) => () => readCodeUse({ CLASSROOM_ROUTER_USAGE_URL: router.url, CLASSROOM_ROUTER_USAGE_TOKEN: "made-up" }, async () => Response.json({ keys: list }));
    const whole = [{ id: models, scopes: [] }, { id: code, scopes: [], code_usd_used_this_month: 0, code_usd_per_month: 5 }];
    // One without what it works for, and one for Claude Code without its two amounts.
    for (const list of [[{ id: models }, whole[1]!], [whole[0]!, { id: code, scopes: ["code", "generate"] }]]) {
      for (const check of [true, false]) expect(await change(["ana"], [], ["generate"], { use: says(list), check })).toMatchObject({ people: [{ skip: expect.stringContaining("didn't say what their keys work for") }] });
      expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
    }
    expect(asked).toEqual([]);
    // Neither is in the list, so there's nothing to take it off.
    expect(await change(["ana"], [], ["generate"], { use: says([]) })).toMatchObject({ people: [{ skip: null }] });
    expect(await modelsOf(db, { userId: people.ana })).not.toContain("generate");
  });

  it("isn't undone by another change at the same time", async () => {
    const id = await addKey("ana", "two", ["code", "generate", "summarize", "speak"]);
    // Both looked at the key before either changed it.
    let looks = 0;
    let both = () => {};
    const looked = new Promise<void>((done) => (both = done));
    const use = async () => {
      const now = await readUse();
      if (++looks === 2) both();
      if (looks <= 2) await looked;
      return now;
    };
    meanwhile = () => new Promise((done) => setTimeout(done, 100));
    const results = await Promise.all([change(["ana"], [], ["generate"], { use }), change(["ana"], [], ["speak", "summarize"], { use })]);
    expect(results).toMatchObject([{ people: [{ skip: null }] }, { people: [{ skip: null }] }]);
    expect(keys[id]!.can).toEqual(["code"]);
    expect(await modelsOf(db, { userId: people.ana })).toEqual(["code"]);
    expect(await db.modelChange.count({ where: { owner: `user:${people.ana}` } })).toBe(0);
  });

  it("saves nothing when the key has something back by the time we look again", async () => {
    const id = await addKey("ana", "back", ["code", "generate", "speak"]);
    // Both the model that was taken, and another one that the key had no more.
    for (const back of ["generate", "image"]) {
      keys[id] = { can: ["code", "generate", "speak"] };
      let looks = 0;
      const use = async () => {
        // The first look, the one after waiting, and the one after the change.
        if (++looks === 3) keys[id]!.can.push(back);
        return readUse();
      };
      expect(await change(["ana"], [], ["generate"], { use })).toMatchObject({ people: [{ skip: expect.stringContaining("still works for something") }] });
      expect(looks).toBe(3);
      expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
    }
    let looks = 0;
    keys[id] = { can: ["code", "generate"] };
    expect(await change(["ana"], [], ["generate"], { use: async () => (++looks === 3 ? { state: "unavailable" } : readUse()) })).toMatchObject({ people: [{ skip: expect.stringContaining("save this again") }] });
    expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
  });

  it("saves nothing when it took so long that someone else could go on", async () => {
    await addKey("ana", "slow", ["generate"]);
    const mine = { where: { owner: `user:${people.ana}` } };
    meanwhile = () => db.modelChange.updateMany({ ...mine, data: { until: new Date(Date.now() - 1_000) } });
    expect(await change(["ana"], [], ["generate"])).toMatchObject({ people: [{ skip: expect.stringContaining("took too long") }] });
    expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
    // One that stopped halfway doesn't keep the next one out.
    await db.modelChange.deleteMany(mine);
    await db.modelChange.create({ data: { ...mine.where, token: randomUUID(), until: new Date(Date.now() - 1_000) } });
    meanwhile = null;
    expect(await change(["ana"], [], ["summarize"], { patience: 0 })).toMatchObject({ people: [{ skip: null }] });
  });

  it("keeps the key where it is until it's done", async () => {
    const id = await addKey("ana", "stays", ["generate"]);
    const claim = await claimModels(db, { userId: people.ana }, 0);
    const move = () => linkKey(db, { actorId: people.admin, routerId: id, kind: "MODELS", userId: people.ben });
    expect(await claimModels(db, { userId: people.ana }, 0)).toBeNull();
    expect(await move()).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Someone is changing") });
    await claim!.release();
    const other = await claimModels(db, { userId: people.ben }, 0);
    expect(await move()).toMatchObject({ ok: false, status: 409 });
    await other!.release();
    expect(await move()).toEqual({ ok: true });
  });

  it("waits for a key that's being made", async () => {
    await db.auditLog.create({ data: { actorId: people.admin, action: "router_key.create_asked", targetType: "user", targetId: people.ana, metadata: {} } });
    expect(await change(["ana"], [], ["summarize"])).toMatchObject({ people: [{ skip: expect.stringContaining("being made") }] });
    expect(await modelsOf(db, { userId: people.ana })).toContain("summarize");
  });
});

describe("someone who loses their staff roles while their change waits", () => {
  /** They're gone by the time the router says what the keys work for. */
  const gone = async () => {
    await adminIs(PROGRAM.staffRoles);
    return readUse();
  };

  it("changes no key, and nothing is saved", async () => {
    const id = await addKey("ana", "waits", ["code", "generate"]);
    expect(await change(["ana"], [], ["generate"], { use: gone })).toMatchObject({ people: [{ skip: expect.stringContaining("Only the staff of") }] });
    expect([asked, keys[id]!.can]).toEqual([[], ["code", "generate"]]);
    expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
    expect(await db.modelChange.count({ where: { owner: `user:${people.ana}` } })).toBe(0);
    await adminIs(ADMIN.staffRoles);
    expect(await changeModels(db, router, { teamIds: [teamId] }, { actorId: people.admin, who: ADMIN, give: [], take: ["generate"], check: false }, gone, fetcher)).toMatchObject({ people: [{ skip: "Your staff roles don't cover the keys of this team." }] });
    expect(await modelsOf(db, { teamId })).toContain("generate");
  });

  it("saves nothing when that happens while a key changes", async () => {
    const id = await addKey("ana", "halfway", ["code", "generate"]);
    meanwhile = () => adminIs(PROGRAM.staffRoles);
    expect(await change(["ana"], [], ["generate"])).toMatchObject({ people: [{ skip: expect.stringContaining("Only the staff of") }] });
    expect(keys[id]!.can).toEqual(["code"]);
    expect(await modelsOf(db, { userId: people.ana })).toContain("generate");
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

describe("a key for someone else", () => {
  const notice = async (owner: { userId: string } | { teamId: string }, told: string[], use?: CodeUse) => linkNotice(db, { routerId: `${RUN}-moves`, owner, told }, use ?? (await readUse()));

  it("says what it works for that they may not use, until that was read", async () => {
    keys[`${RUN}-moves`] = { can: ["generate", "speak", "image"] };
    expect(await notice({ userId: people.ana }, [])).toEqual({ message: expect.stringContaining("Making images and Speech"), beyond: ["image", "speak"] });
    expect(await notice({ teamId }, ["speak"])).toMatchObject({ message: expect.stringContaining("this team"), beyond: ["image", "speak"] });
    expect(await notice({ teamId }, ["speak", "image"])).toBeNull();
    expect(await notice({ userId: people.wes }, [])).toBeNull();
  });

  it("asks again when it moves", async () => {
    const id = await addKey("ana", "moves", ["generate", "speak"]);
    await change(["ben"], ["speak"], []);
    const use = await readUse();
    const move = (told: string[]) => linkKey(db, { actorId: people.admin, routerId: id, kind: "MODELS", userId: people.ben, notice: (tx) => linkNotice(tx, { routerId: id, owner: { userId: people.ben }, told }, use) });
    // Someone takes it away after the router said what the key works for.
    await change(["ben"], [], ["speak"]);
    expect(await move([])).toMatchObject({ ok: false, status: 409, beyond: ["speak"], message: expect.stringContaining("Speech") });
    const owner = async () => (await db.routerKey.findUniqueOrThrow({ where: { routerId: id } })).userId;
    expect(await owner()).toBe(people.ana);
    expect(await move(["speak"])).toEqual({ ok: true });
    expect(await owner()).toBe(people.ben);
  });

  it("stays where it is when the router didn't say what it works for", async () => {
    const id = `${RUN}-moves`;
    for (const use of [{ state: "unavailable" }, { state: "ok", listed: [id], keys: [], models: [] }, { state: "ok", listed: [id], keys: [], models: [{ id, name: "x" }] }] satisfies CodeUse[]) expect(await notice({ userId: people.ana }, [], use)).toMatchObject({ message: expect.stringContaining("didn't say"), beyond: [] });
    expect(await notice({ userId: people.ana }, [], { state: "off" })).toBeNull();
  });
});
