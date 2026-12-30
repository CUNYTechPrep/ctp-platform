// A staff member's backend that goes on with one of CTP's, against the local Postgres (DATABASE_URL) and the accounts
// of the practice router. Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// @ts-expect-error A plain script without types.
import { makeBackends } from "../../scripts/homework/stand-in-backends.mjs";
import { removeAccount } from "../admin/remove-account";
import { takeOffStaff } from "../admin/take-off-staff";
import { createNodeClient } from "../db-node";
import type { Who } from "../permissions";
import { setOwner, type NewOwner } from "./backend-owners";
import { ownerMark, ownerOf } from "./backends";
import { readOwners } from "./owner-rows";
import { changeBackends, readBackends } from "./router-backends";
import { setStaffFailover, staffFailoverSchema, stopFailovers } from "./staff-failover";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the backend tests (see .env)");
const RUN = randomUUID().slice(0, 8);
const db = createNodeClient(DATABASE_URL);
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const OWN = `anthropic:o${RUN}`;
const MAIN = "anthropic:main";
const ON = { failover: MAIN, failoverMax: 50 };
const ADMIN: Who = { roles: ["STAFF"], staffRoles: ["ADMIN"], extraPermissions: [] };
const people: Record<string, string> = {};

type Shown = { id: string; partner?: boolean; limit: number | null; failover?: string | null; failover_max?: number | null; failover_allowed?: boolean; failover_used?: number };
/** `old` is a router from before this. `meanwhile` runs once, right after the next change, and `afterRead` once after the next look. */
function madeUp({ old = false }: { old?: boolean } = {}) {
  const backends = makeBackends({ keys: () => [], limitOf: () => 0 });
  backends.start({ backends: { [MAIN]: { limit: 150 }, "anthropic:abc": { partner: true }, [OWN]: { partner: true, limit: 25 } } });
  const show = () => {
    const { backends: list, ...rest } = backends.show() as { backends: Shown[] };
    return { ...rest, backends: old ? list.map(({ failover_allowed: _allowed, failover_used: _used, ...one }) => one) : list };
  };
  const state = { fails: false, refuses: false, meanwhile: null as (() => Promise<unknown>) | null, afterRead: null as (() => Promise<unknown>) | null };
  const fetcher = vi.fn<typeof fetch>(async (address, init) => {
    if (state.refuses) return new Response("{}", { status: 401 });
    if (init?.method === "GET") {
      const answer = Response.json(show());
      const { afterRead } = state;
      state.afterRead = null;
      await afterRead?.();
      return answer;
    }
    if (state.fails) return new Response("{}", { status: 500 });
    const undo = backends.save();
    const problem = backends.set(JSON.parse(String(init?.body)));
    if (problem) return undo(), new Response("{}", { status: problem });
    const answer = { ...show(), warnings: [], ...(String(address).endsWith("?check=1") ? { check: true } : {}) };
    if ("check" in answer) undo();
    const { meanwhile } = state;
    state.meanwhile = null;
    await meanwhile?.();
    return Response.json(answer);
  });
  return { fetcher, state, own: () => (show().backends as Shown[]).find(({ id }) => id === OWN)!, puts: () => fetcher.mock.calls.filter(([, init]) => init?.method === "PUT") };
}
type Router = ReturnType<typeof madeUp>;
const seenNow = async () => ownerMark(ownerOf({ id: OWN, account: { partner: true } as never }, await readOwners(db)));
const set = async (to: Router, what: typeof ON | null = ON, more: { check?: boolean; seen?: string; backend?: string } = {}) => setStaffFailover(db, router, { actorId: people.admin!, backend: OWN, set: what, seen: await seenNow(), note: "Agreed for spring", ...more }, to.fetcher);
const give = async (to: Router, owner: NewOwner) => setOwner(db, router, { actor: { id: people.admin!, admin: true }, backend: OWN, owner, seen: await seenNow() }, to.fetcher);
const entries = () => db.auditLog.findMany({ where: { actorId: people.admin, action: { startsWith: "router_backend.failover" } }, orderBy: { createdAt: "asc" }, select: { action: true, targetId: true, metadata: true, note: true } });

beforeAll(async () => {
  for (const [name, role] of [["admin", "STAFF"], ["sam", "STAFF"], ["quinn", "STAFF"], ["lee", "STAFF"], ["pat", "EPL_PARTNER"]] as const) people[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `${name}-${RUN}@example.com`, role }, select: { id: true } })).id;
  await db.staffAccess.create({ data: { userId: people.admin!, staffRoles: ["ADMIN"] } });
});
beforeEach(async () => {
  await db.auditLog.deleteMany({ where: { actorId: people.admin } });
  await db.backendOwner.deleteMany({ where: { backend: OWN } });
  await db.backendOwner.create({ data: { backend: OWN, kind: "STAFF", userId: people.sam! } });
});
afterAll(async () => {
  const ids = Object.values(people);
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

describe("a staff member's backend that's full", () => {
  it("goes on with one of CTP's up to a maximum, and stops again, both written down", async () => {
    const to = madeUp();
    expect(await set(to, ON, { check: true })).toEqual({ ok: true });
    expect(to.own()).toMatchObject({ failover: null, failover_allowed: false });
    expect(await entries()).toEqual([]);
    expect(await set(to)).toEqual({ ok: true });
    expect(to.own()).toMatchObject({ failover: MAIN, failover_max: 50, failover_allowed: true });
    expect(await set(to, { ...ON, failoverMax: 80 })).toEqual({ ok: true });
    expect(to.own().failover_max).toBe(80);
    expect(await set(to, null)).toEqual({ ok: true });
    expect(to.own()).toMatchObject({ failover: null, failover_max: null, failover_allowed: false });
    expect(await set(to, null)).toMatchObject({ ok: false, status: 409 });
    const log = await entries();
    expect(log.map(({ action }) => action.split("change")[1])).toEqual(["_asked", "d", "_asked", "d", "_asked", "d"]);
    expect(log[0]).toEqual({ action: "router_backend.failover_change_asked", targetId: OWN, metadata: { set: ON }, note: "Agreed for spring" });
    expect(log[4]!.metadata).toEqual({ set: { failover: null } });
  });

  it("needs a maximum", () => {
    const body = { backend: OWN, seen: "x", set: ON };
    expect(staffFailoverSchema.safeParse(body).success).toBe(true);
    for (const wrong of [{ failover: MAIN }, { failover: MAIN, failoverMax: null }, { ...ON, failoverMax: 0 }, { ...ON, failoverMax: 100_001 }, { ...ON, failover: "workers-ai" }]) expect(staffFailoverSchema.safeParse({ ...body, set: wrong }).success).toBe(false);
  });

  it("never goes on with one that isn't CTP's, and only a staff member's does", async () => {
    const to = madeUp();
    for (const failover of ["anthropic:abc", OWN, "anthropic:none"]) expect(await set(to, { ...ON, failover })).toMatchObject({ ok: false, status: 409 });
    await db.backendOwner.updateMany({ where: { backend: OWN }, data: { kind: "PARTNER", userId: people.pat! } });
    expect(await set(to)).toMatchObject({ ok: false, status: 409 });
    await db.backendOwner.deleteMany({ where: { backend: OWN } });
    expect(await set(to)).toMatchObject({ ok: false, status: 409 });
    expect(await set(to, ON, { backend: MAIN, seen: "CTP" })).toMatchObject({ ok: false, status: 409 });
    expect(to.puts()).toEqual([]);
  });

  it("changes nothing from an old page or with a router that can't do it", async () => {
    const [to, old] = [madeUp(), madeUp({ old: true })];
    expect(await set(to, ON, { seen: `STAFF ${people.quinn}` })).toMatchObject({ ok: false, status: 409 });
    expect(await set(old)).toEqual({ ok: false, status: 503, message: "The classroom router can't do this yet. Nothing changed." });
    expect(await setStaffFailover(db, null, { actorId: people.admin!, backend: OWN, set: ON, seen: "" })).toMatchObject({ status: 503 });
    expect([...to.puts(), ...old.puts()]).toEqual([]);
    const read = await readBackends(router, old.fetcher);
    expect(read.state === "ok" && read.backends.find(({ id }) => id === OWN)!.account).toMatchObject({ failoverAllowed: null, failoverUsed: null });
    // An older router still takes a new owner, and gets only what it knows.
    expect(await give(old, { kind: "STAFF", userId: people.quinn! })).toEqual({ ok: true });
    expect(JSON.parse(String(old.puts()[0]![1]!.body))).toEqual({ backends: { [OWN]: { partner: true, owner_limit: null, failover: null, failover_max: null } } });
  });

  it("isn't for its owner to change", async () => {
    const to = madeUp();
    await set(to);
    const own = (change: object, who: Who = { ...ADMIN, staffRoles: [] }, actorId = people.sam!) => changeBackends(db, router, { actorId, who, change: { backend: OWN, set: change } }, to.fetcher);
    for (const change of [{ failoverMax: 900 }, { failover: null }, { limit: 10, failoverMax: 900 }]) expect(await own(change)).toMatchObject({ ok: false, status: 409 });
    // Not on the usual form either for an Admin who owns it.
    await db.backendOwner.updateMany({ where: { backend: OWN }, data: { userId: people.admin! } });
    expect(await own({ failoverMax: 900 }, ADMIN, people.admin)).toMatchObject({ ok: false, status: 409 });
    expect(await own({ limit: 10 }, ADMIN, people.admin)).toEqual({ ok: true });
    expect(to.own()).toMatchObject({ limit: 10, failover_max: 50, failover_allowed: true });
  });

  it.each([["someone else on staff", "STAFF", "quinn"], ["a partner", "PARTNER", "pat"], ["CTP", "CTP", null]] as const)("stops going on when it goes to %s", async (_, kind, who) => {
    const to = madeUp();
    await set(to);
    expect(await give(to, kind === "CTP" ? { kind } : { kind, userId: people[who]! })).toEqual({ ok: true });
    expect(to.own()).toMatchObject({ partner: kind !== "CTP", failover: null, failover_max: null, failover_allowed: false });
  });

  it("is off when the owner changes at the same moment", async () => {
    const to = madeUp();
    to.state.meanwhile = () => db.backendOwner.updateMany({ where: { backend: OWN }, data: { userId: people.quinn! } });
    expect(await set(to)).toMatchObject({ ok: false, status: 409 });
    expect(to.own().failover_allowed).toBe(false);
    // The other way round: an Admin turns it on while the new owner isn't saved yet.
    to.state.meanwhile = () => set(to);
    expect(await give(to, { kind: "STAFF", userId: people.sam! })).toEqual({ ok: true });
    expect(to.own().failover_allowed).toBe(false);
  });

  it("is off with a backend that nobody owns and that's turned off", async () => {
    const to = madeUp();
    await set(to);
    await db.backendOwner.deleteMany({ where: { backend: OWN } });
    expect(await changeBackends(db, router, { actorId: people.admin!, who: ADMIN, change: { backend: OWN, set: { limit: 0 } } }, to.fetcher)).toEqual({ ok: true });
    expect(to.own()).toMatchObject({ limit: 0, failover: null, failover_allowed: false });
  });

  it("stops before its owner leaves, or they stay", async () => {
    const to = madeUp();
    await set(to);
    const routers = { router: null, scopes: null, backends: router as typeof router | null, readUse: async () => ({ state: "off" }) as const, now: new Date() };
    const leave = async () => {
      const asked = { actorId: people.admin!, userId: people.sam!, from: ["STAFF" as const], to: ["MENTOR" as const], note: "Left the program" };
      const look = await takeOffStaff(db, routers, { ...asked, seen: null }, to.fetcher);
      return takeOffStaff(db, routers, { ...asked, seen: look.ok ? look.seen : "" }, to.fetcher);
    };
    const remove = () => removeAccount(db, { router: null, backends: router, pictures: null, now: new Date() }, { actorId: people.admin!, userId: people.sam! }, to.fetcher);
    to.state.fails = true;
    expect(await leave()).toMatchObject({ ok: false, status: 502, message: expect.stringContaining("still on staff") });
    expect(await remove()).toMatchObject({ ok: false, status: 502, message: expect.stringContaining("still open") });
    expect(await db.backendOwner.count({ where: { backend: OWN } })).toBe(1);
    to.state.fails = false;
    // A router that refuses our token didn't say that it's off.
    to.state.refuses = true;
    expect(await leave()).toMatchObject({ ok: false, status: 502, message: expect.stringContaining("still on staff") });
    expect(await remove()).toMatchObject({ ok: false, status: 502, message: expect.stringContaining("still open") });
    expect(await db.backendOwner.count({ where: { backend: OWN } })).toBe(1);
    to.state.refuses = false;
    // Nor does one that isn't connected anymore.
    routers.backends = null;
    expect(await leave()).toMatchObject({ ok: false, status: 502, message: expect.stringContaining("still on staff") });
    expect(await db.backendOwner.count({ where: { backend: OWN } })).toBe(1);
    expect(to.own().failover_allowed).toBe(true);
    routers.backends = router;
    expect(await leave()).toMatchObject({ ok: true, saved: true });
    expect(to.own().failover_allowed).toBe(false);
    expect(await db.backendOwner.count({ where: { backend: OWN } })).toBe(0);
  });

  it("doesn't take it as off without an address to ask", async () => {
    // The one before this left, in the test above.
    await db.backendOwner.updateMany({ where: { backend: OWN }, data: { userId: people.quinn! } });
    const to = madeUp();
    expect(await set(to)).toEqual({ ok: true });
    const asked = { actorId: people.admin!, backends: [OWN] };
    expect(await stopFailovers(db, { ...router, url: "https://router.example/somewhere-else" }, asked, to.fetcher)).toBe(false);
    expect(await stopFailovers(db, { ...router, url: "https://router.example/somewhere-else" }, { ...asked, backends: [] }, to.fetcher)).toBe(true);
    expect(await stopFailovers(db, router, asked, to.fetcher)).toBe(true);
    expect(to.own().failover_allowed).toBe(false);
  });

  it("is off when an Admin turns it on while its owner leaves", async () => {
    const routers = { router: null, scopes: null, backends: router, readUse: async () => ({ state: "off" }) as const, now: new Date() };
    const asked = { actorId: people.admin!, userId: people.lee!, from: ["STAFF" as const], to: ["MENTOR" as const], note: "Left the program" };
    const back = async () => {
      await db.user.update({ where: { id: people.lee! }, data: { role: "STAFF" } });
      await db.backendOwner.deleteMany({ where: { backend: OWN } });
      await db.backendOwner.create({ data: { backend: OWN, kind: "STAFF", userId: people.lee! } });
    };
    const leave = async (to: Router) => {
      const look = await takeOffStaff(db, routers, { ...asked, seen: null }, to.fetcher);
      return takeOffStaff(db, routers, { ...asked, seen: look.ok ? look.seen : "" }, to.fetcher);
    };
    const remove = (to: Router) => removeAccount(db, { router: null, backends: router, pictures: null, now: new Date() }, { actorId: people.admin!, userId: people.lee! }, to.fetcher);
    for (const [go, done] of [[leave, "They're off staff."], [remove, "The account is closed."]] as const) {
      await back();
      const to = madeUp();
      to.state.afterRead = async () => {
        expect(await set(to)).toEqual({ ok: true });
        // The router stops answering right after that.
        to.state.fails = go === leave;
      };
      const result = await go(to);
      if (go === leave) expect(result).toMatchObject({ ok: false, status: 502, left: true, message: expect.stringContaining(done) });
      else expect(result).toMatchObject({ ok: true });
      expect(to.own().failover_allowed).toBe(go === leave);
      expect(await db.backendOwner.count({ where: { backend: OWN } })).toBe(0);
    }
  });

  it("writes down that a new owner ended it", async () => {
    await db.user.update({ where: { id: people.sam! }, data: { role: "STAFF" } });
    const to = madeUp();
    expect(await set(to)).toEqual({ ok: true });
    for (const [who, ended] of [["quinn", true], ["sam", undefined]] as const) {
      expect(await give(to, { kind: "STAFF", userId: people[who]! })).toEqual({ ok: true });
      const { metadata } = await db.auditLog.findFirstOrThrow({ where: { actorId: people.admin, action: "router_backend.owner_changed" }, orderBy: { createdAt: "desc" }, select: { metadata: true } });
      expect((metadata as { failoverEnded?: boolean }).failoverEnded).toBe(ended);
    }
  });
});
