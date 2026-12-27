import { inspect } from "node:util";
// The router's limits, against the local Postgres (DATABASE_URL) and a made-up router.
// Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { limitsSchema, promptLimitSchema, readRouterLimits, savePromptLimit, saveRouterLimits } from "./router-limits";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the router limit tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const code = { value: 10, default: 10, set: false, max: 90, unit: "usd", period: "month" };
const good = { limits: { vision: { ...code, value: null, default: null }, code, "from-later": code }, changed: null };
const answers = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
let staff = "";
let logged: string[] = [];
const changes = () => db.auditLog.findMany({ where: { actorId: staff }, select: { action: true, metadata: true }, orderBy: { createdAt: "asc" } });
const asked = (limits: object) => ({ action: "router_limits.change_asked", metadata: { limits } });
const outcome = (action: string, limits: object) => ({ action: `router_limits.${action}`, metadata: { limits, asked: expect.any(String) } });

beforeAll(async () => {
  staff = (await db.user.create({ data: { name: `Limits ${RUN}`, email: `limits-${RUN}@ctp-test.example`, role: "STAFF" } })).id;
});
beforeEach(() => {
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...parts: unknown[]) => void logged.push(inspect(parts)));
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(logged.join()).not.toContain("made-up");
});
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: staff } });
  await db.user.deleteMany({ where: { id: staff } });
  await prisma.$disconnect();
});

describe("readRouterLimits", () => {
  it("asks next to the list of keys, and leaves out what it has no name for", async () => {
    const fetcher = answers(good);
    expect(await readRouterLimits(router, fetcher)).toEqual({ state: "ok", limits: [{ name: "code", value: 10, standard: 10, set: false, max: 90, unit: "usd", period: "month" }, { name: "vision", value: null, standard: null, set: false, max: 90, unit: "usd", period: "month" }] });
    expect(fetcher).toHaveBeenCalledWith("https://router.example/admin/limits", expect.objectContaining({ method: "GET", redirect: "manual", headers: expect.objectContaining({ authorization: "Bearer made-up-token" }) }));
  });

  it("has the token limits when the router does, and leaves them out when it doesn't", async () => {
    const prompt = { value: 60_000, default: 50_000, set: true, min: 1000, max: 400_000, unit: "tokens", period: "request" };
    const tokensOf = async (tokens: unknown) => {
      const use = await readRouterLimits(router, answers({ ...good, tokens }));
      return use.state === "ok" ? use.tokens : use;
    };
    expect(await tokensOf({ later: prompt, prompt })).toEqual([{ name: "prompt", value: 60_000, standard: 50_000, set: true, min: 1000, max: 400_000 }]);
    for (const other of [undefined, null, {}, { later: prompt }, { prompt: { ...prompt, unit: "usd" } }, { prompt: { ...prompt, value: 1.5 } }]) expect(await tokensOf(other)).toBeUndefined();
  });

  it("says so without settings or an answer", async () => {
    expect(await readRouterLimits(null)).toEqual({ state: "off" });
    expect(await readRouterLimits({ ...router, url: "https://router.example/other" }, answers(good))).toEqual({ state: "off" });
    for (const fetcher of [answers({}, 500), answers({}, 404), answers({}), answers({ limits: { code: { ...code, value: -1 } } })]) expect(await readRouterLimits(router, fetcher)).toEqual({ state: "unavailable" });
  });
});

describe("saveRouterLimits", () => {
  it("sends only what changed, and writes it down", async () => {
    const fetcher = answers(good);
    expect(await saveRouterLimits(db, router, { actorId: staff, limits: { image: 3, embed: null } }, fetcher)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith("https://router.example/admin/limits", expect.objectContaining({ method: "PUT", body: '{"limits":{"image":3,"embed":null}}' }));
    expect(await changes()).toEqual([asked({ image: 3, embed: null }), outcome("changed", { image: 3, embed: null })]);
  });

  it("sends the token limits by themselves", async () => {
    await db.auditLog.deleteMany({ where: { actorId: staff } });
    const fetcher = answers(good);
    expect(await saveRouterLimits(db, router, { actorId: staff, tokens: { prompt: 80_000, reply_code: null } }, fetcher)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith("https://router.example/admin/limits", expect.objectContaining({ body: '{"tokens":{"prompt":80000,"reply_code":null}}' }));
    const tokens = { prompt: 80_000, reply_code: null };
    expect(await changes()).toEqual([
      { action: "router_limits.change_asked", metadata: { tokens } },
      { action: "router_limits.changed", metadata: { tokens, asked: expect.any(String) } },
    ]);
  });

  it("says so when it didn't work, and writes down what's known about it", async () => {
    const broken = vi.fn<typeof fetch>(async () => Promise.reject(new Error("made-up")));
    for (const [fetcher, status, refused] of [[answers({}, 400), 422, true], [answers({}, 403), 502, true], [answers(null, 302), 502, true], [answers({}, 503), 502, false], [answers({ limits: 1 }), 502, false], [broken, 502, false]] as const) {
      await db.auditLog.deleteMany({ where: { actorId: staff } });
      expect(await saveRouterLimits(db, router, { actorId: staff, limits: { code: 1 } }, fetcher)).toMatchObject({ ok: false, status });
      expect(await changes()).toEqual([asked({ code: 1 }), ...(refused ? [outcome("change_refused", { code: 1 })] : [])]);
    }
    await db.auditLog.deleteMany({ where: { actorId: staff } });
    expect(await saveRouterLimits(db, null, { actorId: staff, limits: { code: 1 } })).toMatchObject({ status: 503 });
    expect(await changes()).toEqual([]);
  });

  it("doesn't ask the router when the change can't be written down", async () => {
    vi.spyOn(db.auditLog, "createManyAndReturn").mockRejectedValue(new Error("made-up"));
    const fetcher = answers(good);
    expect(await saveRouterLimits(db, router, { actorId: staff, limits: { code: 1 } }, fetcher)).toMatchObject({ ok: false, status: 503 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("keeps who asked for what when the database stops after the router changed", async () => {
    await db.auditLog.deleteMany({ where: { actorId: staff } });
    const create = db.auditLog.createManyAndReturn.bind(db.auditLog);
    vi.spyOn(db.auditLog, "createManyAndReturn").mockImplementationOnce(create).mockRejectedValue(new Error("made-up"));
    expect(await saveRouterLimits(db, router, { actorId: staff, limits: { code: 1 } }, answers(good))).toEqual({ ok: true });
    expect(await changes()).toEqual([asked({ code: 1 })]);
    expect(logged.join()).toContain("couldn't be written down");
  });

  it("takes only numbers for limits it knows", () => {
    const ok = (limits: unknown) => limitsSchema.safeParse({ limits }).success;
    expect([{ code: 0 }, { code: 2.5, speak: null }].map(ok)).toEqual([true, true]);
    expect([{}, { code: -1 }, { code: "5" }, { code: Infinity }, { other: 1 }, null].map(ok)).toEqual(Array(6).fill(false));
    const tokens = (list: unknown) => limitsSchema.safeParse({ tokens: list }).success;
    expect([{ prompt: 80_000 }, { reply_code: null }].map(tokens)).toEqual([true, true]);
    expect([{}, { prompt: 0 }, { prompt: 1.5 }, { prompt: "80000" }, { other: 5 }].map(tokens)).toEqual(Array(5).fill(false));
    expect(limitsSchema.safeParse({}).success).toBe(false);
  });
});

describe("savePromptLimit", () => {
  const change = { routerId: "a1b2c3d4", tokens: 200_000 };
  const took = { id: "a1b2c3d4", prompt_tokens: { limit: 200_000, own: 200_000 } };
  const wasAsked = { action: "router_key.prompt_limit_change_asked", metadata: change };
  const cameOf = (action: string) => ({ action: `router_key.prompt_limit_${action}`, metadata: { ...change, asked: expect.any(String) } });
  beforeEach(async () => void (await db.auditLog.deleteMany({ where: { actorId: staff } })));

  it("changes one key, and writes it down", async () => {
    const fetcher = answers(took);
    expect(await savePromptLimit(db, router, { actorId: staff, ...change }, fetcher)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith("https://router.example/admin/keys/a1b2c3d4/prompt-limit", expect.objectContaining({ method: "PUT", redirect: "manual", body: '{"tokens":200000}' }));
    expect(await changes()).toEqual([wasAsked, cameOf("changed")]);
  });

  it("says so when it didn't work, and writes down what's known about it", async () => {
    for (const [fetcher, status, refused] of [[answers({}, 400), 422, true], [answers({}, 404), 404, true], [answers({}, 403), 502, true], [answers({}, 500), 502, false], [answers({ id: "other" }), 502, false]] as const) {
      await db.auditLog.deleteMany({ where: { actorId: staff } });
      expect(await savePromptLimit(db, router, { actorId: staff, ...change }, fetcher)).toMatchObject({ ok: false, status });
      expect(await changes()).toEqual([wasAsked, ...(refused ? [cameOf("change_refused")] : [])]);
    }
    await db.auditLog.deleteMany({ where: { actorId: staff } });
    expect(await savePromptLimit(db, null, { actorId: staff, ...change })).toMatchObject({ status: 503 });
    expect(await changes()).toEqual([]);
  });

  it("doesn't ask the router when the change can't be written down", async () => {
    vi.spyOn(db.auditLog, "createManyAndReturn").mockRejectedValue(new Error("made-up"));
    const fetcher = answers(took);
    expect(await savePromptLimit(db, router, { actorId: staff, ...change }, fetcher)).toMatchObject({ ok: false, status: 503 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("takes the id of a key and whole tokens, never a key", () => {
    const ok = (body: unknown) => promptLimitSchema.safeParse(body).success;
    expect([change, { ...change, tokens: null }].map(ok)).toEqual([true, true]);
    expect([{ ...change, routerId: "sk-made-up-key" }, { ...change, routerId: "a/../b" }, { ...change, tokens: 0 }, { ...change, tokens: 1.5 }, { routerId: "a1" }].map(ok)).toEqual(Array(5).fill(false));
  });
});
