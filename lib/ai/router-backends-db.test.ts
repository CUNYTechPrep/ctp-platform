// The router's accounts, their owners and who used them from when, against the local Postgres
// (DATABASE_URL) and a made-up router. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { writeRoles } from "../admin/roles";
import type { Who } from "../permissions";
import type { Role } from "../roles";
import { ownedBy, saveOwnerLimit, setOwner, type NewOwner } from "./backend-owners";
import type { BackendActor, Backends } from "./backends";
import { fitInWords, fitOf, ownerMark, ownerOf, roomFor } from "./backends";
import { readOwners } from "./owner-rows";
import { checkNewKey, createRouterKey } from "./create-router-key";
import { platformKeyOf } from "./platform-key";
import { backendsSchema, changeBackends, readBackends, withNames } from "./router-backends";
import { linkKey } from "./router-keys";
import { saveKeyLimits, saveRouterLimits } from "./router-limits";
import { setKeyState } from "./stop-router-key";
import { twoSemesters } from "../dev-data/test-cohort";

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
/** The router: how it is before (a GET), and what it says to a change (a PUT). */
const routerWith = (now: unknown, body: unknown = now, status = 200) => vi.fn<typeof fetch>(async (_address, init) => (init?.method === "GET" ? new Response(JSON.stringify(now)) : new Response(JSON.stringify(body), { status })));
const usual = () => answer(account(ABC), account(XYZ));
const tooMuch = { error: { message: "made-up", code: "over_backend_limit" }, over: [{ backend: ABC, over: 12.5, keys_total: 72.5, limit: 60, with_failover: 60 }] };
const sent = (fetcher: ReturnType<typeof answers>) => JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body));
const entries = () => db.auditLog.findMany({ where: { actorId: people.staff! }, select: { action: true, targetType: true, targetId: true, metadata: true }, orderBy: { createdAt: "asc" } });
const rowsOf = (routerId: string) => db.backendKey.findMany({ where: { routerId }, orderBy: { addedAt: "asc" }, select: { backend: true, userId: true, fellow: true, removedAt: true } });
const ADMIN: Who = { roles: ["STAFF"], staffRoles: ["ADMIN"], extraPermissions: [] };
const change = (body: unknown, fetcher: typeof fetch, check = false) => changeBackends(db, router, { actorId: people.staff!, who: ADMIN, check, change: backendsSchema.parse(body) }, fetcher);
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
    const fetcher = routerWith(usual(), { ...usual(), check: true, warnings: [] });
    expect(await change({ routerId: KEY, backend: ABC }, fetcher, true)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenLastCalledWith("https://router.example/admin/backends?check=1", expect.anything());
    expect(await entries()).toEqual([]);
    expect(await rowsOf(KEY)).toEqual([]);
    // Without its word that it was only a check, we don't say that it went well.
    expect(await change({ routerId: KEY, backend: ABC }, answers(answer()), true)).toMatchObject({ ok: false, status: 502 });
  });

  it("says how far over it goes when the router refuses", async () => {
    const result = await change({ uses: { claude: ABC } }, routerWith(usual(), tooMuch, 409));
    expect(result).toMatchObject({ ok: false, status: 409, over: [{ backend: ABC, kind: "over", over: 12.5, keysTotal: 72.5 }] });
    expect(result.ok || fitInWords(result.over![0]!)).toMatch(/\$72.50 a month. It has \$60.00, so that's \$12.50 too much/);
    expect((await entries()).map(({ action }) => action)).toEqual(["router_backend.uses_change_asked", "router_backend.uses_change_refused"]);
    expect(await change({ uses: { claude: ABC } }, routerWith(usual(), {}, 409))).toEqual({ ok: false, status: 502, message: expect.any(String) });
    expect(await change({ backend: ABC, set: { name: "Example" } }, routerWith(usual(), {}, 400))).toMatchObject({ status: 422 });
    expect(await changeBackends(db, null, { actorId: people.staff!, who: ADMIN, change: { routerId: KEY, backend: null } })).toMatchObject({ status: 503 });
  });

  it("takes only settings it knows, and never a key", () => {
    const good = [{ uses: { claude: ABC } }, { platform: { routerId: "1a", backend: null } }, { routerId: "1a", backend: ABC }, { backend: "elevenlabs", set: { limit: 5 } }];
    const bad = [{}, { uses: { other: ABC } }, { uses: { claude: "workers-ai" } }, { backend: ABC, set: {} }, { backend: ABC, set: { owner_limit: 5 } }, { backend: ABC, set: { partner: true } }, { backend: ABC, set: { ownerLimit: 5 } }, { backend: ABC, set: { name: "sk-made-up" } }, { backend: ABC, set: { limit: -1 } }, { backend: ABC, set: { warn: 101 } }, { routerId: "sk-made-up", backend: ABC }, { routerId: "1a", backend: "../x" }];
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

  it("moves the other keys of that person along, but not one that's off", async () => {
    const [first, second, off] = [`s1-${RUN}`, `s2-${RUN}`, `s3-${RUN}`];
    await db.routerKey.createMany({ data: [first, second, off].map((routerId) => ({ routerId, kind: "MODELS" as const, userId: people.ben! })) });
    try {
      await setKeyState(db, router, { actorId: people.staff!, routerId: off, state: "off" }, answers({ id: off, state: "off" }));
      expect(await change({ routerId: first, backend: ABC }, answers(answer(account(ABC, { keys: [first, second, off] }))))).toEqual({ ok: true });
      expect((await rowsOf(second)).map(({ backend, removedAt }) => [backend, removedAt])).toEqual([[ABC, null]]);
      expect(await rowsOf(off)).toEqual([]);
    } finally {
      await db.backendKey.deleteMany({ where: { routerId: { in: [first, second, off] } } });
      await db.routerKey.deleteMany({ where: { routerId: { in: [first, second, off] } } });
    }
  });

  it("has nothing about a key that never had an account of its own, or a change that didn't happen", async () => {
    await change({ routerId: OTHER, backend: ABC }, routerWith(usual(), tooMuch, 409));
    await linkKey(db, { actorId: people.staff!, routerId: OTHER, kind: "MODELS", userId: people.ana! });
    expect(await rowsOf(OTHER)).toEqual([]);
  });
});

describe("the platform's own key", () => {
  const FREE = `k3-${RUN}`;
  const FREE_2 = `k4-${RUN}`;
  const state = (own: string | null = null, more: object = {}) => answer(account(ABC, { partner: true, keys: own === ABC ? [FREE] : [] }), account(XYZ, { keys: own === XYZ ? [FREE] : [], ...more }));
  let before: string | null;
  // There's one row for the whole platform, so whatever a developer picked is put back.
  beforeAll(async () => void (before = await platformKeyOf(db)));
  beforeEach(async () => void (await db.platformKey.deleteMany({})));
  afterAll(async () => {
    await db.platformKey.deleteMany({});
    if (before) await db.platformKey.create({ data: { routerId: before } });
    await db.backendKey.deleteMany({ where: { routerId: { in: [FREE, FREE_2] } } });
  });
  beforeEach(async () => {
    await db.backendOwner.deleteMany({ where: { backend: ABC } });
    await db.backendOwner.create({ data: { backend: ABC, userId: people.staff!, kind: "STAFF" } });
  });
  const pick = (routerId = FREE) => db.platformKey.create({ data: { routerId } });

  it("is the one staff picked, and the one before goes back to the usual account", async () => {
    const fetcher = answers(state());
    await change({ platform: { routerId: FREE, backend: XYZ } }, fetcher);
    expect(sent(fetcher)).toEqual({ keys: { [FREE]: XYZ } });
    expect(await platformKeyOf(db)).toBe(FREE);
    await change({ uses: { batch: XYZ }, platform: { routerId: FREE_2, backend: null } }, fetcher);
    expect(sent(fetcher)).toEqual({ uses: { batch: XYZ }, keys: { [FREE]: null, [FREE_2]: null } });
    expect(await platformKeyOf(db)).toBe(FREE_2);
    // Another one can be picked, and not none.
    expect(backendsSchema.safeParse({ platform: { routerId: null, backend: null } }).success).toBe(false);
  });

  it.each([
    ["its own account", { platform: { routerId: "FREE", backend: ABC } }, null, {}],
    ["a key with an account", { routerId: "FREE", backend: ABC }, null, {}],
    ["the one for app keys", { uses: { claude: ABC } }, null, {}],
    ["the one for Claude Code", { uses: { claude_code: ABC } }, null, {}],
    ["when the usual one is full", { backend: "anthropic:main", set: { failover: ABC } }, null, {}],
    ["when its own is full", { backend: XYZ, set: { failover: ABC } }, XYZ, {}],
    ["when the one after its own is full", { platform: { routerId: "FREE", backend: XYZ } }, null, { failover: ABC }],
  ])("never uses an account that isn't CTP's: %s", async (_name, body, own, more) => {
    await pick();
    const fetcher = answers(state(own, more));
    const asked = JSON.parse(JSON.stringify(body).replaceAll("FREE", FREE));
    for (const check of [true, false]) expect(await change(asked, fetcher, check)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Nothing changed") });
    expect(fetcher.mock.calls.every(([, init]) => init?.method === "GET")).toBe(true);
    expect(await entries()).toEqual([]);
    expect(await platformKeyOf(db)).toBe(FREE);
  });

  it.each([["its own", XYZ, XYZ], ["the usual one", null, "anthropic:main"]])("keeps %s with CTP", async (_name, own, backend) => {
    await pick();
    const fetcher = answers(state(own));
    expect(await setOwner(db, router, { actor: { id: people.staff!, admin: true }, backend, owner: { kind: "PARTNER", userId: people.pat! }, seen: "CTP" }, fetcher)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Nothing changed") });
    expect(fetcher.mock.calls.every(([, init]) => init?.method === "GET")).toBe(true);
  });

  it("doesn't stand in the way of any other key, and nothing moves when the router doesn't say how it is", async () => {
    await pick();
    expect(await change({ routerId: KEY, backend: ABC }, answers(state()))).toEqual({ ok: true });
    await change({ routerId: KEY, backend: null }, answers(state()));
    expect(await change({ uses: { batch: XYZ } }, answers({}, 500))).toMatchObject({ ok: false, status: 503 });
  });

  it("can't be paused, turned off or given to someone until there's another one", async () => {
    await pick();
    const fetcher = answers({ id: FREE, state: "off" });
    for (const state of ["paused", "off"] as const) expect(await setKeyState(db, router, { actorId: people.staff!, routerId: FREE, state }, fetcher)).toMatchObject({ ok: false, status: 409, platform: true });
    expect(fetcher).not.toHaveBeenCalled();
    expect(await linkKey(db, { actorId: people.staff!, routerId: FREE, kind: "MODELS", userId: people.ana! })).toMatchObject({ ok: false, status: 409 });
    expect(await change({ platform: { routerId: OTHER, backend: null } }, answers(state()))).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("belongs to a person or a team") });
    await change({ platform: { routerId: FREE_2, backend: null } }, answers(state()));
    expect(await setKeyState(db, router, { actorId: people.staff!, routerId: FREE, state: "off" }, fetcher)).toEqual({ ok: true });
  });
});

describe("the owner", () => {
  const theirs = (more: object = {}) => answer(account(ABC, { partner: true, ...more }));
  const paid = (more: object = {}) => answers(theirs(more));
  const CTP = { kind: "CTP" } as const;
  const as = (kind: "STAFF" | "PARTNER", who: string) => ({ kind, userId: people[who]! });
  const markOf = async (partner: boolean) => ownerMark(ownerOf({ id: ABC, account: { partner } as never }, await readOwners(db)));
  /** From how it is now to someone else, with the router's answer to that. */
  const give = async (owner: NewOwner, { before = {}, after = {}, seen, actor = { id: people.staff!, admin: true }, check = false }: { before?: object; after?: object; seen?: string; actor?: BackendActor; check?: boolean } = {}) => {
    const now = { partner: (await rows()).length > 0, ...before };
    const fetcher = routerWith(answer(account(ABC, now)), { ...answer(account(ABC, { partner: owner.kind !== "CTP", ...after })), ...(check ? { check: true, warnings: [] } : {}) });
    const result = await setOwner(db, router, { actor, backend: ABC, owner, seen: seen ?? (await markOf(now.partner)), check }, fetcher);
    return { result, fetcher };
  };
  const owned = async (who = "pat", fetcher = paid()) => {
    const result = await ownedBy(db, router, people[who]!, fetcher);
    return result.state === "ok" ? result.backends.map(({ id }) => id) : result.state;
  };
  const rows = () => db.backendOwner.findMany({ where: { backend: ABC }, select: { userId: true, kind: true } });
  const puts = (fetcher: ReturnType<typeof answers>) => fetcher.mock.calls.filter(([, init]) => init?.method === "PUT");
  const removed = async () => (await entries()).filter(({ action }) => action === "router_backend.owner_removed").map(({ targetId, metadata }) => [targetId, metadata]);
  beforeEach(async () => void (await db.backendOwner.deleteMany({ where: { backend: ABC } })));
  const own = (kind: "STAFF" | "PARTNER", ...who: string[]) => db.backendOwner.createMany({ data: who.map((name) => ({ backend: ABC, kind, userId: people[name]!, createdAt: new Date("2026-01-01") })) });

  it("is CTP, one on staff or one partner, and a change is written down with both", async () => {
    const { result, fetcher } = await give(as("PARTNER", "pat"));
    expect(result).toEqual({ ok: true });
    expect(sent(fetcher)).toEqual({ backends: { [ABC]: { partner: true, owner_limit: null, failover: null, failover_max: null } } });
    expect(await rows()).toEqual([{ userId: people.pat, kind: "PARTNER" }]);
    expect(await owned()).toEqual([ABC]);
    const metadata = { from: "CTP", fromUsers: [], to: "PARTNER", toUsers: [people.pat], keys: 0 };
    expect(await entries()).toEqual([
      { action: "router_backend.owner_change_asked", targetType: "router_backend", targetId: ABC, metadata },
      { action: "router_backend.owner_changed", targetType: "router_backend", targetId: ABC, metadata: { ...metadata, asked: expect.any(String) } },
    ]);
    expect((await give(as("STAFF", "ta"))).result).toEqual({ ok: true });
    expect(await rows()).toEqual([{ userId: people.ta, kind: "STAFF" }]);
    expect(await owned()).toEqual([]);
    const back = await give(CTP);
    expect(sent(back.fetcher)).toEqual({ backends: { [ABC]: { partner: false, owner_limit: null } } });
    expect(await rows()).toEqual([]);
  });

  it("isn't anyone without the role, the one it has already, or for a backend that isn't there", async () => {
    for (const owner of [as("PARTNER", "ana"), as("STAFF", "pat"), as("PARTNER", "staff"), CTP]) expect((await give(owner)).result).toMatchObject({ ok: false, status: 409 });
    expect(await setOwner(db, router, { actor: { id: people.staff!, admin: true }, backend: ABC, owner: as("PARTNER", "pat"), seen: "CTP" }, answers(answer()))).toMatchObject({ ok: false, status: 404 });
    expect(await setOwner(db, router, { actor: { id: people.staff!, admin: true }, backend: ABC, owner: as("PARTNER", "pat"), seen: "CTP" }, answers({}, 500))).toMatchObject({ ok: false, status: 503 });
    expect(await rows()).toEqual([]);
    expect(await entries()).toEqual([]);
  });

  it("doesn't change with a check, from an old page, or when the router refuses", async () => {
    expect((await give(as("PARTNER", "pat"), { check: true })).result).toEqual({ ok: true });
    expect((await give(as("PARTNER", "pat"), { seen: "PARTNER someone" })).result).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("look again") });
    expect(await setOwner(db, router, { actor: { id: people.staff!, admin: true }, backend: ABC, owner: as("PARTNER", "pat"), seen: "CTP" }, routerWith(usual(), {}, 400))).toMatchObject({ ok: false, status: 422 });
    expect(await rows()).toEqual([]);
  });

  it("stays CTP when everyone's keys use it, or another one goes on with it", async () => {
    const all = { ...usual(), uses: { claude: "anthropic:main", claude_code: ABC, batch: "anthropic:main" } };
    for (const now of [all, answer(account(ABC), account(XYZ, { failover: ABC }))]) {
      const fetcher = answers(now);
      expect(await setOwner(db, router, { actor: { id: people.staff!, admin: true }, backend: ABC, owner: as("STAFF", "ta"), seen: "CTP" }, fetcher)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Nothing changed") });
      expect(puts(fetcher)).toEqual([]);
    }
  });

  it("on staff is the only one who changes it, and an Admin can add keys or give it to someone else", async () => {
    await own("STAFF", "ta");
    const limit = { backend: ABC, set: { limit: 5 } };
    const by = (id: string, who: Who, body: unknown, fetcher = paid()) => changeBackends(db, router, { actorId: id, who, change: backendsSchema.parse(body) }, fetcher);
    const plain: Who = { roles: ["STAFF"], staffRoles: [], extraPermissions: [] };
    const fetcher = paid();
    expect(await change(limit, fetcher)).toMatchObject({ ok: false, status: 403 });
    expect(puts(fetcher)).toEqual([]);
    expect(await change({ routerId: KEY, backend: ABC }, paid())).toEqual({ ok: true });
    expect(await change({ routerId: OTHER, backend: null }, paid({ keys: [OTHER] }))).toMatchObject({ ok: false, status: 403 });
    expect(await change({ platform: { routerId: OTHER, backend: null } }, paid({ keys: [OTHER] }))).toMatchObject({ ok: false, status: 403 });
    expect(await by(people.ta!, plain, limit)).toEqual({ ok: true });
    // Their own key, and nobody's they don't handle. Nothing about another backend either.
    await db.routerKey.update({ where: { routerId: OTHER }, data: { userId: people.ta! } });
    await db.routerKey.update({ where: { routerId: KEY }, data: { userId: people.ana! } });
    expect(await by(people.ta!, plain, { routerId: OTHER, backend: ABC })).toEqual({ ok: true });
    expect(await by(people.ta!, plain, { routerId: KEY, backend: ABC })).toMatchObject({ ok: false, status: 403 });
    for (const body of [{ backend: XYZ, set: { limit: 5 } }, { backend: "anthropic:main", set: { limit: 5 } }, { uses: { claude: XYZ } }, { routerId: OTHER, backend: XYZ }]) expect(await by(people.ta!, plain, body, answers(answer(account(ABC, { partner: true, keys: [OTHER] }), account(XYZ))))).toMatchObject({ ok: false, status: 403 });
    // Someone else can't have the key while it's on that backend.
    expect(await linkKey(db, { actorId: people.staff!, routerId: OTHER, kind: "MODELS", userId: people.ana! })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("someone on staff") });
    expect(await by(people.ta!, plain, { routerId: OTHER, backend: null }, paid({ keys: [OTHER] }))).toEqual({ ok: true });
    expect((await give(CTP, { actor: { id: people.quinn!, admin: false } })).result).toMatchObject({ ok: false, status: 403 });
    expect((await give(CTP)).result).toEqual({ ok: true });
    await own("STAFF", "ta");
    expect((await give(CTP, { actor: { id: people.ta!, admin: false } })).result).toEqual({ ok: true });
  });

  it("is needed before it gets a key again, once the last one left", async () => {
    expect(await change({ backend: ABC, set: { limit: 5 } }, paid())).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("needs an owner") });
    expect(await change({ routerId: KEY, backend: ABC }, paid())).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("needs an owner") });
    expect(await change({ backend: ABC, set: { limit: 0 } }, paid())).toEqual({ ok: true });
    expect(await change({ routerId: KEY, backend: null }, paid({ keys: [KEY] }))).toEqual({ ok: true });
    expect((await give(CTP, { before: { partner: true } })).result).toEqual({ ok: true });
  });

  it("of several from before stays until staff pick one, who keeps their day", async () => {
    await own("PARTNER", "pat", "quinn");
    expect([await owned(), await owned("quinn")]).toEqual([[ABC], [ABC]]);
    expect((await give(as("PARTNER", "pat"))).result).toEqual({ ok: true });
    expect(await db.backendOwner.findMany({ where: { backend: ABC }, select: { userId: true, createdAt: true } })).toEqual([{ userId: people.pat, createdAt: new Date("2026-01-01") }]);
    expect(await owned("quinn")).toEqual([]);
  });

  it("only counts while the router says that it isn't CTP's", async () => {
    await own("PARTNER", "pat");
    expect(await owned("pat", paid({ partner: false }))).toEqual([]);
    expect(await owned("pat", answers({}, 500))).toBe("unavailable");
    const fetcher = paid({ partner: false });
    expect(await saveOwnerLimit(db, router, { actorId: people.pat!, backend: ABC, limit: 5 }, fetcher)).toMatchObject({ ok: false, status: 404 });
    expect(await saveOwnerLimit(db, router, { actorId: people.quinn!, backend: ABC, limit: 5 }, paid())).toMatchObject({ ok: false, status: 404 });
    expect(puts(fetcher)).toEqual([]);
    // Every time, so nothing from a minute ago counts.
    const twice = paid();
    await owned("pat", twice);
    await owned("pat", twice);
    expect(twice).toHaveBeenCalledTimes(2);
  });

  it("who's a partner gets only fellows of their cohorts, by every way there", async () => {
    await own("PARTNER", "pat");
    const link = (who: string) => linkKey(db, { actorId: people.staff!, routerId: KEY, kind: "CODE", userId: people[who]! });
    const add = (routerId = KEY) => change({ routerId, backend: ABC }, paid({ keys: [routerId] }));
    await link("ana");
    for (const check of [true, false]) expect(await change({ routerId: KEY, backend: ABC }, paid(), check)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Cohorts page") });
    const cohort = await db.cohort.create({ data: { name: `Paid ${RUN}`, ...twoSemesters(`paid-${RUN}`), partners: { create: { userId: people.pat! } }, memberships: { create: { userId: people.ana!, role: "FELLOW" } } } });
    try {
      expect(await add()).toEqual({ ok: true });
      // Ben isn't in the cohort, and someone who isn't a fellow is for staff to decide about.
      expect(await link("ben")).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("Model backends page") });
      expect(await link("ta")).toEqual({ ok: true });
      expect(await link("ana")).toEqual({ ok: true });
      // Quinn doesn't work with Ana's cohort, so Ana's key doesn't move along.
      const before = { keys: [KEY, OTHER] };
      expect((await give(as("PARTNER", "quinn"), { before, check: true })).result).toEqual({ ok: true, stops: [`ana ${RUN}`] });
      const { result, fetcher } = await give(as("PARTNER", "quinn"), { before });
      expect(result).toEqual({ ok: true, stops: [`ana ${RUN}`] });
      expect(sent(fetcher)).toMatchObject({ keys: { [KEY]: null } });
      expect((await rowsOf(KEY)).filter(({ removedAt }) => !removedAt)).toEqual([]);
      expect((await give(as("PARTNER", "pat"), { before })).result).toEqual({ ok: true });
      // The same for a team's key.
      const semester = await db.semester.findFirstOrThrow({ where: { cohortId: cohort.id }, select: { id: true } });
      const team = await db.team.create({ data: { name: "Owls", track: "WEB_DEV", cohortId: cohort.id, semesterId: semester.id } });
      await db.routerKey.create({ data: { routerId: `t1-${RUN}`, kind: "MODELS", teamId: team.id, environment: "STAGING" } });
      const withTeam = { keys: [`t1-${RUN}`] };
      expect((await give(as("PARTNER", "quinn"), { before: withTeam, check: true })).result).toEqual({ ok: true, stops: ["Owls (team)"] });
      expect((await give(as("STAFF", "ta"), { before: withTeam, check: true })).result).toEqual({ ok: true });
      await db.routerKey.delete({ where: { routerId: `t1-${RUN}` } });
      await db.cohort.update({ where: { id: cohort.id }, data: { endsOn: new Date("2026-01-01") } });
      expect(await add()).toMatchObject({ ok: false, status: 409 });
      // Back to the usual accounts always works.
      expect(await change({ routerId: KEY, backend: null }, paid())).toEqual({ ok: true });
      expect(await link("ben")).toEqual({ ok: true });
    } finally {
      await db.cohort.delete({ where: { id: cohort.id } });
    }
  });

  it("doesn't count while their account is suspended", async () => {
    await own("PARTNER", "pat");
    await db.user.update({ where: { id: people.pat! }, data: { status: "SUSPENDED" } });
    expect(await owned()).toEqual([]);
    expect((await readOwners(db)).find(({ id }) => id === people.pat)?.active).toBe(false);
    expect(await markOf(true)).toBe("NONE");
    await db.user.update({ where: { id: people.pat! }, data: { status: "ACTIVE" } });
  });

  it("sets their own limit, and hears when the keys could use more", async () => {
    await own("PARTNER", "pat");
    const fetcher = paid({ owner_limit: 20, holds: 20, over: 5 });
    expect(await saveOwnerLimit(db, router, { actorId: people.pat!, backend: ABC, limit: 20 }, fetcher)).toEqual({ ok: true, over: true });
    expect(sent(fetcher)).toEqual({ backends: { [ABC]: { owner_limit: 20 } } });
    expect((await db.auditLog.findMany({ where: { actorId: people.pat! }, orderBy: { createdAt: "asc" }, select: { action: true } })).map(({ action }) => action)).toEqual(["router_backend.owner_limit_change_asked", "router_backend.owner_limit_changed"]);
    // The router has another one, so we don't say it's saved.
    expect(await saveOwnerLimit(db, router, { actorId: people.pat!, backend: ABC, limit: null }, fetcher)).toMatchObject({ ok: false, status: 502 });
  });

  it("ends with the role that goes with it, and doesn't come back with it", async () => {
    const roles = (who: string, from: Role[], to: Role[]) => db.$transaction((tx) => writeRoles(tx, { actorId: people.staff!, source: "admin", changes: [{ userId: people[who]!, from, to }] }));
    await own("PARTNER", "pat");
    await roles("pat", ["EPL_PARTNER"], ["EPL_PARTNER", "MENTOR"]);
    expect(await rows()).toHaveLength(1);
    await roles("pat", ["EPL_PARTNER", "MENTOR"], ["MENTOR"]);
    expect(await rows()).toEqual([]);
    expect(await removed()).toEqual([[people.pat, { backend: ABC }]]);
    await roles("pat", ["MENTOR"], ["EPL_PARTNER"]);
    expect(await owned()).toEqual([]);
    await own("STAFF", "ta");
    await roles("ta", ["STAFF"], ["EPL_PARTNER"]);
    expect(await rows()).toEqual([]);
    await roles("ta", ["EPL_PARTNER"], ["STAFF"]);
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
    const result = await createRouterKey(db, router, { actorId: people.staff!, userId: people.ana!, models: ["code"], lastDay: null }, answers(tooMuch, 409));
    expect(result).toMatchObject({ ok: false, status: 409, message: expect.stringContaining("no key was made"), over: [{ over: 12.5 }] });
    await db.auditLog.deleteMany({ where: { actorId: people.staff! } });
    const fetcher = answers({ check: true, warnings: [] });
    expect(await checkNewKey(router, ["code"], fetcher)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith("https://router.example/admin/keys?check=1", expect.objectContaining({ method: "POST", body: '{"name":"check","scopes":["code"]}' }));
    expect(await entries()).toEqual([]);
  });
});
