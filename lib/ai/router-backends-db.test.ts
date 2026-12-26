// The router's accounts, their owners and who used them from when, against the local Postgres
// (DATABASE_URL) and a made-up router. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { listOwners, ownedBy, setOwner } from "./backend-owners";
import type { Backends } from "./backends";
import { fitInWords, fitOf, roomFor } from "./backends";
import { checkNewKey, createRouterKey } from "./create-router-key";
import { backendsSchema, changeBackends, platformKeyOf, readBackends, saveOwnerLimit, withNames } from "./router-backends";
import { linkKey } from "./router-keys";
import { saveKeyLimits, saveRouterLimits } from "./router-limits";
import { setKeyState } from "./stop-router-key";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the backend tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const KEY = `k1-${RUN}`;
const OTHER = `k2-${RUN}`;
/** Accounts of this run, so two runs at once don't meet. */
const ABC = `anthropic:a${RUN}`;
const XYZ = `anthropic:x${RUN}`;
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const people: Record<string, string> = {};

const base = { name: null, unit: "usd", ready: true, uses: [], limit: null, owner_limit: null, holds: null, warn: 80, used: 0, runs_out: null, keys_total: 0, with_failover: null, checked: false, over: 0, percent: null, near: false, only_with_failover: false };
const account = (id: string, more: object = {}) => ({ ...base, id, partner: false, keys: [], failover: null, failover_max: null, failover_ready: false, ...more });
const answer = (...backends: object[]) => ({ backends: [account("anthropic:main", { uses: ["claude", "claude_code", "batch"] }), ...backends, { ...base, id: "workers-ai" }], uses: { claude: "anthropic:main", claude_code: "anthropic:main", batch: "anthropic:main" }, changed: null });
const answers = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const tooMuch = { error: { message: "made-up", code: "over_backend_limit" }, over: [{ backend: ABC, over: 12.5, keys_total: 72.5, limit: 60, with_failover: 60 }] };
const sent = (fetcher: ReturnType<typeof answers>) => JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body));
const entries = () => db.auditLog.findMany({ where: { actorId: people.staff! }, select: { action: true, targetType: true, targetId: true, metadata: true }, orderBy: { createdAt: "asc" } });
const rowsOf = (routerId: string) => db.backendKey.findMany({ where: { routerId }, orderBy: { addedAt: "asc" }, select: { backend: true, userId: true, fellow: true, removedAt: true } });
const change = (body: unknown, fetcher: typeof fetch, check = false) => changeBackends(db, router, { actorId: people.staff!, check, change: backendsSchema.parse(body) }, fetcher);
const ok = async (...backends: object[]): Promise<Backends> => readBackends(router, answers(answer(...backends)));

beforeAll(async () => {
  for (const [name, role] of [["staff", "STAFF"], ["ana", "FELLOW"], ["ben", "FELLOW"], ["ta", "STAFF"], ["pat", "EPL_PARTNER"], ["quinn", "EPL_PARTNER"]] as const) people[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${name}-${RUN}@ctp-test.example`, role } })).id;
  await db.routerKey.createMany({ data: [{ routerId: KEY, kind: "CODE", userId: people.ana! }, { routerId: OTHER, kind: "MODELS", userId: people.ta! }] });
});
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await db.auditLog.deleteMany({ where: { actorId: people.staff! } });
});
afterAll(async () => {
  await db.platformKey.deleteMany({ where: { routerId: { in: [KEY, OTHER] } } });
  await db.backendKey.deleteMany({ where: { routerId: { in: [KEY, OTHER] } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: Object.values(people) } } });
  await db.user.deleteMany({ where: { id: { in: Object.values(people) } } });
  await prisma.$disconnect();
});

describe("reading the accounts", () => {
  it("asks next to the list of keys", async () => {
    const fetcher = answers(answer(account(ABC, { name: "Example", partner: true, keys: ["1a2b3c4d"], limit: 60, owner_limit: 40, holds: 40, over: 5, keys_total: 45, with_failover: 40, checked: true })));
    const use = await readBackends(router, fetcher);
    expect(fetcher).toHaveBeenCalledWith("https://router.example/admin/backends", expect.objectContaining({ method: "GET", redirect: "manual" }));
    if (use.state !== "ok") throw new Error("not ok");
    expect(use.backends[1]).toMatchObject({ id: ABC, name: "Example", ownerLimit: 40, holds: 40, over: 5, account: { partner: true, keys: ["1a2b3c4d"] } });
    expect(use.backends[2]!.account).toBeNull();
    expect(fitInWords(fitOf(use.backends[1]!)!)).toBe("Example: all keys together could use $45.00 a month, which is $5.00 more than it has. Everything on it stops when its $40.00 is used.");
    expect(fitOf(use.backends[0]!)).toBeNull();
    expect(roomFor(use, "claude")).toBeNull();
  });

  it("is off without a token or on an older router, and never makes up numbers", async () => {
    expect(await readBackends(null)).toEqual({ state: "off" });
    for (const status of [401, 403, 404]) expect(await readBackends(router, answers({}, status))).toEqual({ state: "off" });
    for (const fetcher of [answers({}, 500), answers({}), answers({ ...answer(), uses: {} }), vi.fn<typeof fetch>(async () => Promise.reject(new Error("no")))]) expect(await readBackends(router, fetcher)).toEqual({ state: "unavailable" });
  });
});

describe("changing the accounts", () => {
  it("writes down who asked, sends only what changed, and writes down what came of it", async () => {
    const fetcher = answers({ ...answer(account(ABC)), warnings: [{ backend: ABC, kind: "near", keys_total: 55, limit: 60, with_failover: 60, percent: 91.7 }] });
    const result = await change({ backend: ABC, set: { name: " Example ", limit: 60, failoverMax: null } }, fetcher);
    expect(result).toMatchObject({ ok: true, warnings: [{ backend: ABC, kind: "near", keysTotal: 55 }] });
    expect(withNames(result, await ok(account(ABC, { name: "Example" })))).toMatchObject({ warnings: [{ name: "Example" }] });
    expect(sent(fetcher)).toEqual({ backends: { [ABC]: { name: "Example", limit: 60, failover_max: null } } });
    const set = { name: "Example", limit: 60, failoverMax: null };
    expect(await entries()).toEqual([
      { action: "router_backend.change_asked", targetType: "router_backend", targetId: ABC, metadata: { set } },
      { action: "router_backend.changed", targetType: "router_backend", targetId: ABC, metadata: { set, asked: expect.any(String) } },
    ]);
  });

  it("only looks with check, and saves nothing", async () => {
    const fetcher = answers({ ...answer(), check: true, warnings: [] });
    expect(await change({ routerId: KEY, backend: ABC }, fetcher, true)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith("https://router.example/admin/backends?check=1", expect.anything());
    expect(await entries()).toEqual([]);
    expect(await rowsOf(KEY)).toEqual([]);
    // Without its word that it was only a check, we don't say that it went well.
    expect(await change({ routerId: KEY, backend: ABC }, answers(answer()), true)).toMatchObject({ ok: false, status: 502 });
  });

  it("says how far over it goes when the router refuses", async () => {
    const result = await change({ uses: { claude: ABC } }, answers(tooMuch, 409));
    expect(result).toMatchObject({ ok: false, status: 409, over: [{ backend: ABC, kind: "over", over: 12.5, keysTotal: 72.5 }] });
    expect(result.ok || fitInWords(result.over![0]!)).toMatch(/\$72.50 a month. It has \$60.00, so that's \$12.50 too much/);
    expect((await entries()).map(({ action }) => action)).toEqual(["router_backend.uses_change_asked", "router_backend.uses_change_refused"]);
    expect(await change({ uses: { claude: ABC } }, answers({}, 409))).toEqual({ ok: false, status: 502, message: expect.any(String) });
    expect(await change({ backend: ABC, set: { partner: true } }, answers({}, 400))).toMatchObject({ status: 422 });
    expect(await changeBackends(db, null, { actorId: people.staff!, change: { routerId: KEY, backend: null } })).toMatchObject({ status: 503 });
  });

  it("takes the owner's limit away when no partner pays anymore", async () => {
    const fetcher = answers(answer());
    await change({ backend: ABC, set: { partner: false } }, fetcher);
    expect(sent(fetcher)).toEqual({ backends: { [ABC]: { partner: false, owner_limit: null } } });
  });

  it("takes only settings it knows, and never a key", () => {
    const good = [{ uses: { claude: ABC } }, { platform: { routerId: "1a", backend: null } }, { routerId: "1a", backend: ABC }, { backend: "elevenlabs", set: { limit: 5 } }];
    const bad = [{}, { uses: { other: ABC } }, { uses: { claude: "workers-ai" } }, { backend: ABC, set: {} }, { backend: ABC, set: { owner_limit: 5 } }, { backend: ABC, set: { ownerLimit: 5 } }, { backend: ABC, set: { name: "sk-made-up" } }, { backend: ABC, set: { limit: -1 } }, { backend: ABC, set: { warn: 101 } }, { routerId: "sk-made-up", backend: ABC }, { routerId: "1a", backend: "../x" }];
    expect(good.map((body) => backendsSchema.safeParse(body).success)).toEqual(good.map(() => true));
    expect(bad.map((body) => backendsSchema.safeParse(body).success)).toEqual(bad.map(() => false));
  });
});

describe("who used an account, from when to when", () => {
  it("has a row for each time, also when the key goes to someone else or is turned off", async () => {
    await change({ routerId: KEY, backend: ABC }, answers(answer(account(ABC, { keys: [KEY] }))));
    await change({ routerId: KEY, backend: ABC }, answers(answer(account(ABC, { keys: [KEY] }))));
    expect(await rowsOf(KEY)).toEqual([{ backend: ABC, userId: people.ana, fellow: true, removedAt: null }]);
    await linkKey(db, { actorId: people.staff!, routerId: KEY, kind: "CODE", userId: people.ben! });
    await linkKey(db, { actorId: people.staff!, routerId: KEY, kind: "CODE", userId: null });
    await linkKey(db, { actorId: people.staff!, routerId: KEY, kind: "CODE", userId: people.ta! });
    expect((await rowsOf(KEY)).map(({ userId, fellow, removedAt }) => [userId, fellow, removedAt === null])).toEqual([[people.ana, true, false], [people.ben, true, false], [null, false, false], [people.ta, false, true]]);
    await change({ routerId: KEY, backend: XYZ }, answers(answer(account(XYZ, { keys: [KEY] }))));
    expect((await rowsOf(KEY)).filter(({ removedAt }) => !removedAt)).toEqual([{ backend: XYZ, userId: people.ta, fellow: false, removedAt: null }]);
    await setKeyState(db, router, { actorId: people.staff!, routerId: KEY, state: "off" }, answers({ id: KEY, state: "off" }));
    expect((await rowsOf(KEY)).filter(({ removedAt }) => !removedAt)).toEqual([]);
  });

  it("has nothing about a key that never had an account of its own, or a change that didn't happen", async () => {
    await change({ routerId: OTHER, backend: ABC }, answers(tooMuch, 409));
    await linkKey(db, { actorId: people.staff!, routerId: OTHER, kind: "MODELS", userId: people.ana! });
    expect(await rowsOf(OTHER)).toEqual([]);
  });
});

describe("the platform's own key", () => {
  it("is the one staff picked, and the one before goes back to the usual account", async () => {
    // There's one row for the whole platform, so whatever a developer picked is put back.
    const before = await platformKeyOf(db);
    try {
      await db.platformKey.deleteMany({});
      const fetcher = answers(answer());
      await change({ platform: { routerId: KEY, backend: XYZ } }, fetcher);
      expect(sent(fetcher)).toEqual({ keys: { [KEY]: XYZ } });
      expect(await platformKeyOf(db)).toBe(KEY);
      await change({ uses: { batch: XYZ }, platform: { routerId: OTHER, backend: null } }, fetcher);
      expect(sent(fetcher)).toEqual({ uses: { batch: XYZ }, keys: { [KEY]: null, [OTHER]: null } });
      await change({ platform: { routerId: null, backend: null } }, fetcher);
      expect(sent(fetcher)).toEqual({ keys: { [OTHER]: null } });
      expect(await platformKeyOf(db)).toBeNull();
    } finally {
      await db.platformKey.deleteMany({});
      if (before) await db.platformKey.create({ data: { routerId: before } });
    }
  });
});

describe("the owners", () => {
  const set = async (who: string, owner: boolean, more: object = { partner: true }) => setOwner(db, await ok(account(ABC, more)), { actorId: people.staff!, backend: ABC, userId: people[who]!, owner });

  it("are EPL partners of an account that a partner pays for, and staff's changes are written down once", async () => {
    expect(await set("ana", true)).toMatchObject({ ok: false, status: 409 });
    expect(await set("pat", true, { partner: false })).toMatchObject({ ok: false, status: 409 });
    expect(await setOwner(db, await ok(), { actorId: people.staff!, backend: ABC, userId: people.pat!, owner: true })).toMatchObject({ ok: false, status: 404 });
    expect(await setOwner(db, { state: "unavailable" }, { actorId: people.staff!, backend: ABC, userId: people.pat!, owner: true })).toMatchObject({ ok: false, status: 503 });
    expect([await set("pat", true), await set("pat", true)]).toEqual([{ ok: true }, { ok: true }]);
    expect(await entries()).toEqual([{ action: "router_backend.owner_added", targetType: "user", targetId: people.pat, metadata: { backend: ABC } }]);
    expect(await ownedBy(db, people.pat!)).toEqual([ABC]);
    expect(await ownedBy(db, people.quinn!)).toEqual([]);
  });

  it("aren't owners anymore without the role or with a closed account, and staff see that", async () => {
    const mine = async () => [(await ownedBy(db, people.pat!)).length, (await listOwners(db)).owners.find(({ id }) => id === people.pat)?.active, (await listOwners(db)).partners.some(({ id }) => id === people.pat)];
    expect(await mine()).toEqual([1, true, true]);
    await db.user.update({ where: { id: people.pat! }, data: { role: "ALUMNI" } });
    expect(await mine()).toEqual([0, false, false]);
    await db.user.update({ where: { id: people.pat! }, data: { role: "EPL_PARTNER", status: "CLOSED" } });
    expect(await mine()).toEqual([0, false, false]);
    await db.user.update({ where: { id: people.pat! }, data: { status: "ACTIVE" } });
    expect(await set("pat", false)).toEqual({ ok: true });
    expect(await mine()).toEqual([0, undefined, true]);
  });

  it("set their own limit, and hear when the keys could use more", async () => {
    const fetcher = answers(answer(account(ABC, { owner_limit: 20, holds: 20, over: 5 })));
    expect(await saveOwnerLimit(db, router, { actorId: people.staff!, backend: ABC, limit: 20 }, fetcher)).toEqual({ ok: true, over: true });
    expect(sent(fetcher)).toEqual({ backends: { [ABC]: { owner_limit: 20 } } });
    expect((await entries()).map(({ action, metadata }) => [action, (metadata as { limit: number }).limit])).toEqual([["router_backend.owner_limit_change_asked", 20], ["router_backend.owner_limit_changed", 20]]);
    // The router has another one, so we don't say it's saved.
    expect(await saveOwnerLimit(db, router, { actorId: people.staff!, backend: ABC, limit: null }, fetcher)).toMatchObject({ ok: false, status: 502 });
  });
});

describe("a hard stop anywhere else", () => {
  it("comes with the account and the amounts for a limit, one key's limit and resuming a key", async () => {
    const over = { ok: false, status: 409, over: [{ backend: ABC, over: 12.5 }] };
    expect(await saveRouterLimits(db, router, { actorId: people.staff!, limits: { claude_month: 90 } }, answers(tooMuch, 409))).toMatchObject(over);
    const fetcher = answers({ id: KEY, warnings: [] });
    expect(await saveKeyLimits(db, router, { actorId: people.staff!, routerId: KEY, limits: { code: 5 } }, fetcher)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith(`https://router.example/admin/keys/${KEY}/limits`, expect.objectContaining({ method: "PUT", body: '{"limits":{"code":5}}' }));
    expect(await saveKeyLimits(db, router, { actorId: people.staff!, routerId: KEY, limits: { code: 90 }, check: true }, answers(tooMuch, 409))).toMatchObject(over);
    expect(await setKeyState(db, router, { actorId: people.staff!, routerId: KEY, state: "active" }, answers(tooMuch, 409))).toMatchObject(over);
    const off = await setKeyState(db, router, { actorId: people.staff!, routerId: KEY, state: "active" }, answers({}, 409));
    expect(off).toMatchObject({ status: 409, message: expect.stringContaining("off for good") });
    expect(off).not.toHaveProperty("over");
  });

  it("comes with a new key, and a check makes none", async () => {
    const result = await createRouterKey(db, router, { actorId: people.staff!, userId: people.ana!, kind: "CODE", lastDay: null }, answers(tooMuch, 409));
    expect(result).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("no key was made"), over: [{ over: 12.5 }] });
    await db.auditLog.deleteMany({ where: { actorId: people.staff! } });
    const fetcher = answers({ check: true, warnings: [] });
    expect(await checkNewKey(router, "CODE", fetcher)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith("https://router.example/admin/keys?check=1", expect.objectContaining({ method: "POST", body: '{"name":"check","scopes":["code"]}' }));
    expect(await entries()).toEqual([]);
  });
});
