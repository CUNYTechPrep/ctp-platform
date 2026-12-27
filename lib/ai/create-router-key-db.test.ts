import { inspect } from "node:util";
// Creating a key, against the local Postgres (DATABASE_URL) and a
// made-up router. Every fixture has a per-run suffix and is removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Role } from "../../generated/prisma-node/enums";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import type { ModelName } from "./models";
import { createKeySchema, createRouterKey, keyMaker } from "./create-router-key";
import { linkKey } from "./router-keys";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the router key tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const people: Record<"staff" | "ana" | "ben" | "cy" | "mentor", string> = { staff: "", ana: "", ben: "", cy: "", mentor: "" };
const env = { CLASSROOM_ROUTER_USAGE_URL: "https://router.example/admin/keys", CLASSROOM_ROUTER_CREATE_TOKEN: "made-up-token" };
const router = keyMaker(env);
const KEY = "sk-made-up-secret-part";
const answers = (body: unknown, status = 201) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const good = (id: string, scopes = ["code"]) => answers({ id, name: "x", scopes, key: KEY, note: "store this key now" });
const keysOf = async (who: keyof typeof people) => (await db.routerKey.findMany({ where: { userId: people[who] }, orderBy: { createdAt: "asc" } })).map(({ routerId, kind }) => [routerId, kind]);
const create = (who: keyof typeof people, fetcher: typeof fetch, models: ModelName[] = ["code"], lastDay: string | null = null) => createRouterKey(db, router, { actorId: people.staff, userId: people[who], models, lastDay }, fetcher);
let logged: string[] = [];

beforeAll(async () => {
  for (const [name, role] of [["staff", "STAFF"], ["ana", "FELLOW"], ["ben", "FELLOW"], ["cy", "FELLOW"], ["mentor", "MENTOR"]] as [keyof typeof people, Role][]) {
    people[name] = (await db.user.create({ data: { name: `Create ${name} ${RUN}`, email: `create-${name}-${RUN}@ctp-test.example`, role } })).id;
  }
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: people.staff } });
  await db.user.deleteMany({ where: { id: { in: Object.values(people) } } });
  await prisma.$disconnect();
});
beforeEach(() => {
  logged = [];
  for (const way of ["error", "warn", "log", "info"] as const) vi.spyOn(console, way).mockImplementation((...parts: unknown[]) => void logged.push(inspect(parts)));
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(logged.join()).not.toMatch(/sk-|made-up/);
});

describe("createRouterKey", () => {
  it("makes a key only for Claude Code, links it, and saves its id and never the key", async () => {
    const fetcher = good(`${RUN}-a`);
    expect(await create("ana", fetcher)).toEqual({ ok: true, key: KEY, linked: true, recorded: true, expires: null });
    expect(await keysOf("ana")).toEqual([[`${RUN}-a`, "CODE"]]);
    const [url, init] = fetcher.mock.calls[0]!;
    expect([url, init?.method, init?.redirect, new Headers(init?.headers).get("authorization")]).toEqual([env.CLASSROOM_ROUTER_USAGE_URL, "POST", "manual", "Bearer made-up-token"]);
    const sent = JSON.parse(String(init?.body)) as { name: string };
    expect(sent).toEqual({ name: expect.stringMatching(/^code-[0-9a-f]{8}$/), scopes: ["code"], expires: null });
    const log = await db.auditLog.findMany({ where: { targetId: people.ana } });
    expect(log.map(({ action }) => action).sort()).toEqual(["router_key.create_asked", "router_key.created", "router_key.given"]);
    const asked = log.find(({ action }) => action === "router_key.create_asked")!;
    expect(asked).toMatchObject({ actorId: people.staff, metadata: { kind: "CODE", name: sent.name, lastDay: null } });
    expect(log.find(({ action }) => action === "router_key.created")).toMatchObject({ metadata: { asked: asked.id, routerId: `${RUN}-a`, lastDay: null, expires: null } });
    expect(JSON.stringify([log, await db.routerKey.findMany({ where: { userId: people.ana } })])).not.toContain(KEY);
  });

  it("makes a second one, for the models and never for code too", async () => {
    const fetcher = good(`${RUN}-m`, ["generate", "vision"]);
    expect(await create("ana", fetcher, ["vision", "generate"])).toEqual({ ok: true, key: KEY, linked: true, recorded: true, expires: null });
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ name: expect.stringMatching(/^models-[0-9a-f]{8}$/), scopes: ["vision", "generate"], expires: null });
    expect(await keysOf("ana")).toEqual([[`${RUN}-a`, "CODE"], [`${RUN}-m`, "MODELS"]]);
    for (const scopes of [["generate", "code"], ["code"], []]) expect(await create("ben", good(`${RUN}-n`, scopes), ["generate"])).toMatchObject({ ok: false, status: 502 });
  });

  it("asks for the end of the last day, and says what the router made of it", async () => {
    const year = new Date().getFullYear() + 1;
    const fetcher = answers({ id: `${RUN}-e`, name: "x", scopes: ["code"], key: KEY, expires: `${year}-05-16T04:00:00.000Z` });
    expect(await create("ana", fetcher, ["code"], `${year}-05-15`)).toMatchObject({ ok: true, expires: `${year}-05-16T04:00:00.000Z` });
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toMatchObject({ expires: `${year}-05-16T04:00:00.000Z` });
    expect(await db.auditLog.findFirst({ where: { action: "router_key.created", metadata: { path: ["routerId"], equals: `${RUN}-e` } } })).toMatchObject({ metadata: { lastDay: `${year}-05-15`, expires: `${year}-05-16T04:00:00.000Z` } });
    // A router that doesn't know about end dates makes a key without one.
    expect(await create("ana", good(`${RUN}-f`), ["code"], `${year}-05-15`)).toMatchObject({ ok: true, expires: null });
    const never = good(`${RUN}-g`);
    for (const day of ["2020-05-15", `${year}-02-30`, "2999-05-15", "soon"]) expect(await create("ana", never, ["code"], day)).toMatchObject({ ok: false, status: 422 });
    expect(never).not.toHaveBeenCalled();
  });

  it("makes no other kind", () => {
    expect(createKeySchema.safeParse({ userId: "a", models: ["speak"], lastDay: null }).success).toBe(true);
    for (const kind of ["ADMIN", "code", "*", undefined]) expect(createKeySchema.safeParse({ userId: "a", kind, lastDay: null }).success).toBe(false);
  });

  it("doesn't ask the router for somebody who can't have one", async () => {
    const fetcher = good(`${RUN}-b`);
    expect(await create("mentor", fetcher)).toMatchObject({ ok: false, status: 409 });
    expect(await createRouterKey(db, router, { actorId: people.staff, userId: "nobody", models: ["code"], lastDay: null }, fetcher)).toMatchObject({ ok: false, status: 404 });
    expect(await createRouterKey(db, null, { actorId: people.staff, userId: people.ben, models: ["code"], lastDay: null }, fetcher)).toMatchObject({ ok: false, status: 503 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("says no only when the router did, and otherwise that there may be a key", async () => {
    expect(await create("ben", answers({ error: "no" }, 429))).toMatchObject({ ok: false, message: expect.stringContaining("as many keys as it may") });
    expect(await create("ben", answers({ error: "no" }, 403))).toMatchObject({ ok: false, message: expect.stringContaining("refused") });
    const broken = vi.fn<typeof fetch>(async () => Promise.reject(new Error(KEY)));
    for (const fetcher of [broken, answers({}, 502), answers({ id: "x", key: KEY }), answers({ id: KEY, key: KEY, scopes: ["code"] }), answers({ id: "x", key: KEY, scopes: ["code", "generate"] })]) {
      const result = await create("ben", fetcher);
      expect(result).toMatchObject({ ok: false, status: 502, message: expect.stringContaining("couldn't tell") });
      expect(JSON.stringify(result)).not.toContain("sk-");
    }
    expect(await keysOf("ben")).toEqual([]);
    const actions = (await db.auditLog.findMany({ where: { targetId: people.ben } })).map(({ action }) => action);
    expect(actions.filter((action) => action === "router_key.create_refused")).toHaveLength(2);
    expect(actions).not.toContain("router_key.created");
  });

  it("makes no key when it can't be written down first", async () => {
    vi.spyOn(db.auditLog, "createManyAndReturn").mockRejectedValue(new Error(KEY));
    const fetcher = good(`${RUN}-x`);
    expect(await create("ben", fetcher)).toMatchObject({ ok: false, status: 503, message: expect.stringContaining("no key was made") });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("still gives the key when the database stops after the router made it", async () => {
    const write = db.auditLog.createManyAndReturn.bind(db.auditLog);
    vi.spyOn(db.auditLog, "createManyAndReturn").mockImplementationOnce(write).mockRejectedValue(new Error(KEY));
    vi.spyOn(db, "$transaction").mockRejectedValue(new Error(KEY));
    expect(await create("ana", good(`${RUN}-y`))).toEqual({ ok: true, key: KEY, linked: false, recorded: false, expires: null });
  });

  it("still gives the key when it can't be linked", async () => {
    // They stop being a fellow while the router makes it.
    const slow = vi.fn<typeof fetch>(async (...given) => {
      await db.user.update({ where: { id: people.cy }, data: { role: "ALUMNI" } });
      return good(`${RUN}-c`)(...given);
    });
    expect(await create("cy", slow)).toEqual({ ok: true, key: KEY, linked: false, recorded: true, expires: null });
    expect(await keysOf("cy")).toEqual([]);
    // Staff can link it to somebody later.
    expect(await linkKey(db, { actorId: people.staff, routerId: `${RUN}-c`, kind: "CODE", userId: people.ben })).toEqual({ ok: true });
  });
});

describe("keyMaker", () => {
  it("is off without both settings, and never uses the read-only token or plain http", () => {
    expect(router).not.toBeNull();
    for (const wrong of [{}, { ...env, CLASSROOM_ROUTER_CREATE_TOKEN: " " }, { ...env, CLASSROOM_ROUTER_CREATE_TOKEN: "", CLASSROOM_ROUTER_USAGE_TOKEN: "read" }, { ...env, CLASSROOM_ROUTER_USAGE_URL: "" }, { ...env, CLASSROOM_ROUTER_USAGE_URL: "http://router.example/admin/keys" }]) expect(keyMaker(wrong)).toBeNull();
  });
});
