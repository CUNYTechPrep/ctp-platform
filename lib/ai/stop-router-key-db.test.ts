import { inspect } from "node:util";
// Pausing a key, against the local Postgres (DATABASE_URL) and a made-up router.
// Fixtures have a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { keyStateSchema, setKeyState } from "./stop-router-key";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the router key tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const people = { staff: "", ana: "" };
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const answers = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const set = (state: "active" | "paused" | "off", fetcher: typeof fetch) => setKeyState(db, router, { actorId: people.staff, routerId: RUN, state }, fetcher);
const actions = async () => (await db.auditLog.findMany({ where: { actorId: people.staff }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).map(({ action, targetId }) => [action, targetId]);
let logged: string[] = [];

beforeAll(async () => {
  for (const [name, role] of [["staff", "STAFF"], ["ana", "FELLOW"]] as const) people[name] = (await db.user.create({ data: { name: `Stop ${name} ${RUN}`, email: `stop-${name}-${RUN}@ctp-test.example`, role } })).id;
  await db.routerKey.create({ data: { routerId: RUN, kind: "CODE", userId: people.ana } });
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
  await db.auditLog.deleteMany({ where: { actorId: people.staff } });
  await db.user.deleteMany({ where: { id: { in: Object.values(people) } } });
  await prisma.$disconnect();
});

describe("setKeyState", () => {
  it("asks the router, and keeps whose key it is", async () => {
    const fetcher = answers({ id: RUN, name: "x", state: "paused" });
    expect(await set("paused", fetcher)).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith(`https://router.example/admin/keys/${RUN}/state`, expect.objectContaining({ method: "POST", body: '{"state":"paused"}', redirect: "manual", headers: expect.objectContaining({ authorization: "Bearer made-up-token" }) }));
    expect(await set("active", answers({ id: RUN, state: "active" }))).toEqual({ ok: true });
    expect(await set("off", answers({ id: RUN, state: "off" }))).toEqual({ ok: true });
    expect(await actions()).toEqual(["paused", "resumed", "turned_off"].flatMap((done) => [["router_key.change_asked", RUN], [`router_key.${done}`, RUN]]));
    expect(await db.auditLog.findFirst({ where: { actorId: people.staff, action: "router_key.change_asked" }, orderBy: { createdAt: "asc" } })).toMatchObject({ metadata: { routerId: RUN, state: "paused" } });
    const { id } = await db.auditLog.findFirstOrThrow({ where: { actorId: people.staff, action: "router_key.change_asked", metadata: { path: ["state"], equals: "off" } } });
    expect(await db.auditLog.findFirst({ where: { actorId: people.staff, action: "router_key.turned_off" } })).toMatchObject({ metadata: { asked: id } });
    expect(await db.routerKey.findUnique({ where: { routerId: RUN } })).toMatchObject({ userId: people.ana });
  });

  it("says so when it didn't work, and writes down what's known about it", async () => {
    const broken = vi.fn<typeof fetch>(async () => Promise.reject(new Error("made-up")));
    for (const [fetcher, status, refused] of [[answers({}, 404), 404, true], [answers({}, 409), 409, true], [answers({}, 403), 502, true], [answers(null, 302), 502, true], [answers({}, 500), 502, false], [answers({ id: "other", state: "off" }), 502, false], [answers({ id: RUN, state: "active" }), 502, false], [broken, 502, false]] as const) {
      await db.auditLog.deleteMany({ where: { actorId: people.staff } });
      expect(await set("off", fetcher)).toMatchObject({ ok: false, status });
      expect(await actions()).toEqual([["router_key.change_asked", RUN], ...(refused ? [["router_key.change_refused", RUN]] : [])]);
    }
    await db.auditLog.deleteMany({ where: { actorId: people.staff } });
    expect(await setKeyState(db, null, { actorId: people.staff, routerId: RUN, state: "off" })).toMatchObject({ ok: false, status: 503 });
    expect(await actions()).toEqual([]);
  });

  it("doesn't ask the router when it can't be written down, and says the key still works", async () => {
    vi.spyOn(db.auditLog, "createManyAndReturn").mockRejectedValue(new Error("made-up"));
    const fetcher = answers({ id: RUN, state: "off" });
    expect(await set("off", fetcher)).toMatchObject({ ok: false, status: 503, message: expect.stringContaining("not turned off and may still work") });
    expect(await set("paused", fetcher)).toMatchObject({ ok: false, status: 503, message: expect.stringContaining("still works") });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("keeps who asked for what when the database stops after the router changed", async () => {
    const create = db.auditLog.createManyAndReturn.bind(db.auditLog);
    vi.spyOn(db.auditLog, "createManyAndReturn").mockImplementationOnce(create).mockRejectedValue(new Error("made-up"));
    expect(await set("off", answers({ id: RUN, state: "off" }))).toEqual({ ok: true });
    expect(await actions()).toEqual([["router_key.change_asked", RUN]]);
    expect(logged.join()).toContain("couldn't be written down");
  });

  it("takes only the id of a key, and one of three states", () => {
    const ok = (routerId: string, state: string) => keyStateSchema.safeParse({ routerId, state }).success;
    expect([ok("1a2b3c4d", "off"), ok("sk-short", "off"), ok("../keys", "off"), ok("1a2b3c4d", "deleted")]).toEqual([true, false, false, false]);
  });
});
