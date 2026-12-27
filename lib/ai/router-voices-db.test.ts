// The voices of apps, against the local Postgres (DATABASE_URL) and a made-up router.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { readAccountVoices, readRouterVoices, saveRouterVoices, voicesSchema } from "./router-voices";
import { idProblem, nameFrom, nameProblem, type VoiceList } from "./voice-list";

const RUN = randomUUID().slice(0, 8);
const prisma = new PrismaClient({ adapter: createAdapter(process.env.DATABASE_URL!) });
const db = prisma as unknown as Db;
const router = { url: "https://router.example/admin/keys", token: "made-up-token" };
const voice = (name: string) => ({ name, id: `made0up0${name}00000000` });
const OWN: VoiceList = { voices: [voice("calm"), voice("bright")], default: "calm" };
const NEXT: VoiceList = { voices: [voice("calm"), voice("deep")], default: "deep" };
const shown = (list: VoiceList, more: object = {}) => ({ ...list, set: false, changed: null, setting: OWN, max: 20, ...more });
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** Says what it has, and then what comes of the change. */
const talks = (now: unknown, then?: () => Response) => vi.fn<typeof fetch>(async (_, init) => (init?.method === "PUT" ? then!() : answer(now)));

let staff = "";
let logged: string[] = [];
const written = () => db.auditLog.findMany({ where: { actorId: staff }, select: { action: true, metadata: true, note: true }, orderBy: { createdAt: "asc" } });
const save = (list: VoiceList | null, fetcher: typeof fetch, seen = OWN) => saveRouterVoices(db, router, { actorId: staff, list, seen, note: "For the demo" }, fetcher);

beforeAll(async () => {
  staff = (await db.user.create({ data: { name: `Voices ${RUN}`, email: `voices-${RUN}@ctp-test.example`, role: "STAFF" } })).id;
});
beforeEach(() => {
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...parts: unknown[]) => void logged.push(inspect(parts)));
});
afterEach(async () => {
  vi.restoreAllMocks();
  expect(logged.join()).not.toContain("made-up");
  await db.auditLog.deleteMany({ where: { actorId: staff } });
});
afterAll(async () => {
  await db.user.deleteMany({ where: { id: staff } });
  await prisma.$disconnect();
});

describe("reading the voices", () => {
  it("asks next to the list of keys, with the token for voices", async () => {
    const fetcher = talks(shown(NEXT, { set: true }));
    expect(await readRouterVoices(router, fetcher)).toEqual({ state: "ok", ...NEXT, set: true, own: OWN, max: 20 });
    expect(fetcher).toHaveBeenCalledWith("https://router.example/admin/voices", expect.objectContaining({ method: "GET", redirect: "manual", headers: expect.objectContaining({ authorization: "Bearer made-up-token" }) }));
  });

  it("isn't set up without a token or on an older router, and is unavailable when something is wrong", async () => {
    expect(await readRouterVoices(null)).toEqual({ state: "off" });
    expect(await readRouterVoices(router, async () => answer({}, 404))).toEqual({ state: "off" });
    for (const fetcher of [async () => answer({}, 403), async () => answer({ voices: [] }), async () => { throw new Error("made-up-token"); }]) expect(await readRouterVoices(router, fetcher)).toEqual({ state: "unavailable" });
  });

  it("takes nothing on trust from the ElevenLabs account", async () => {
    const id = "made0up0rachel000000";
    const account = (voices: object[], more: object = {}) => readAccountVoices(router, async () => answer({ available: true, voices, more: false, ...more }));
    expect(await account([{ id, name: "Rachel\u202e\n", sample: "https://samples.example/a.mp3" }, { id: "../x", name: "No", sample: null }])).toEqual({ state: "ok", more: false, voices: [{ id, name: "Rachel", sample: "https://samples.example/a.mp3" }] });
    for (const sample of ["javascript:alert(1)", "http://samples.example/a.mp3", "data:audio/wav;base64,x", "https://a:b@samples.example/a.mp3", "https://samples.example:8443/a.mp3", "nothing", "", null]) expect(await account([{ id, name: "Rachel", sample }]), String(sample)).toMatchObject({ voices: [{ sample: null }] });
    for (const reason of ["no_key", "not_allowed", "failed"]) expect(await account([], { available: false, reason })).toEqual({ state: reason });
    expect(await account([], { available: false, reason: "new" })).toEqual({ state: "failed" });
    expect(await readAccountVoices(router, async () => answer({}, 404))).toEqual({ state: "off" });
    expect(await readAccountVoices(router, async () => answer({}, 500))).toEqual({ state: "failed" });
  });
});

describe("saving the voices", () => {
  it("sends the whole list, and writes down what was asked and what came of it", async () => {
    const fetcher = talks(shown(OWN), () => answer(shown(NEXT, { set: true })));
    expect(await save(NEXT, fetcher)).toEqual({ ok: true });
    expect(JSON.parse(fetcher.mock.calls[1]![1]!.body as string)).toEqual(NEXT);
    const metadata = { ...NEXT, own: false, added: ["deep"], removed: ["bright"] };
    expect(await written()).toEqual([
      { action: "router_voices.change_asked", metadata, note: "For the demo" },
      { action: "router_voices.changed", metadata: { ...metadata, asked: expect.any(String) }, note: null },
    ]);
  });

  it("goes back to the router's own list", async () => {
    const fetcher = talks(shown(NEXT, { set: true }), () => answer(shown(OWN)));
    expect(await save(null, fetcher, NEXT)).toEqual({ ok: true });
    expect(fetcher.mock.calls[1]![1]!.body).toBe('{"voices":null}');
    expect((await written())[0]).toMatchObject({ metadata: { own: true, default: "calm", added: ["bright"], removed: ["deep"] } });
  });

  it("changes nothing when someone else changed the list, or the router can't be asked", async () => {
    const other = talks(shown(NEXT, { set: true }));
    expect(await save(null, other)).toMatchObject({ ok: false, status: 409 });
    expect(await save(NEXT, async () => answer({}, 500))).toMatchObject({ ok: false, status: 502 });
    expect(await save(NEXT, async () => answer({}, 404))).toMatchObject({ ok: false, status: 503 });
    expect(await saveRouterVoices(db, null, { actorId: staff, list: NEXT, seen: OWN, note: "x" })).toMatchObject({ ok: false, status: 503 });
    expect(other.mock.calls.every(([, init]) => init?.method === "GET")).toBe(true);
    expect(await written()).toEqual([]);
  });

  it("says when the router refused, and when it isn't clear", async () => {
    expect(await save(NEXT, talks(shown(OWN), () => answer({}, 400)))).toMatchObject({ ok: false, status: 422 });
    expect((await written()).map(({ action }) => action)).toEqual(["router_voices.change_asked", "router_voices.change_refused"]);
    await db.auditLog.deleteMany({ where: { actorId: staff } });
    for (const then of [() => answer({}, 503), () => answer(shown(OWN))]) expect(await save(NEXT, talks(shown(OWN), then))).toMatchObject({ ok: false, status: 502 });
    expect((await written()).map(({ action }) => action)).toEqual(["router_voices.change_asked", "router_voices.change_asked"]);
  });
});

describe("a list to save", () => {
  const fits = (list: unknown) => voicesSchema.safeParse({ list, seen: OWN, note: "Why not" }).success;
  it("has names an app can send, each once, and one of them is the default", () => {
    expect([fits(OWN), fits(null)]).toEqual([true, true]);
    const wrong = [undefined, {}, { voices: [], default: "" }, { ...OWN, default: "deep" }, { ...OWN, more: 1 }, { voices: [voice("calm"), { ...voice("deep"), name: "CALM" }], default: "calm" }, { voices: Array.from({ length: 21 }, (_, at) => voice(`v${at}`)), default: "v0" }];
    for (const list of wrong) expect(fits(list), JSON.stringify(list)).toBe(false);
    for (const name of ["", "-calm", "two words", "x".repeat(33), "é"]) expect([fits({ voices: [{ ...voice("calm"), name }], default: name }), nameProblem(name, [])]).toEqual([false, expect.any(String)]);
    for (const id of ["short", "x".repeat(41), "../../v1/voices", "with space00"]) expect([fits({ voices: [{ name: "calm", id }], default: "calm" }), idProblem(id)]).toEqual([false, expect.any(String)]);
  });

  it("gets a name to start from", () => {
    expect([nameFrom("Señor Eco", []), nameFrom("Calm", OWN.voices), nameFrom("深い", [])]).toEqual(["senor-eco", "calm-2", "voice"]);
    expect(nameProblem(nameFrom("Rachel - the very long name of a narrator", []), [])).toBeNull();
    expect(nameProblem("Bright", OWN.voices)).toBe("Another voice has that name.");
  });
});
