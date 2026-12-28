import { afterEach, describe, expect, it, vi } from "vitest";

import { createMemoryStore } from "./auth/rate-limit";
import { canShowSent, isPractice, keepSent, readSent } from "./dev-sent";

const env = vi.hoisted(() => ({ now: {} as Record<string, unknown> }));
const store = vi.hoisted(() => ({ now: null as unknown }));
vi.mock("./env", async (real) => ({ ...(await real<typeof import("./env")>()), readRuntimeEnv: async () => env.now }));
vi.mock("./auth/runtime", () => ({ kvFromEnv: () => store.now }));

const { GET } = await import("../app/api/dev/sent/route");
const LOCAL = { LOCAL_SIGN_IN: "1", BETTER_AUTH_URL: "http://localhost:8787", DATABASE_URL: "postgresql://a:b@localhost:5432/c" };

afterEach(() => {
  env.now = {};
});

describe("what would have gone out", () => {
  it("is only kept and shown on your own computer", () => {
    expect(canShowSent(LOCAL)).toBe(true);
    expect(canShowSent({ ...LOCAL, LOCAL_SIGN_IN: "", DEV_OUTBOX: "1" })).toBe(true);
    for (const env of [{ DEV_OUTBOX: "1" }, { ...LOCAL, DEV_OUTBOX: "1", BETTER_AUTH_URL: "https://platform.example" }, { ...LOCAL, DEV_OUTBOX: "1", DATABASE_URL: "postgresql://a:b@db.example/c" }, { ...LOCAL, LOCAL_SIGN_IN: "" }]) expect(canShowSent(env)).toBe(false);
    expect(isPractice({ DEV_OUTBOX: "1" })).toBe(true);
    expect(isPractice(LOCAL)).toBe(true);
    expect(isPractice({ ...LOCAL, BETTER_AUTH_URL: "https://platform.example" })).toBe(false);
    expect(isPractice({})).toBe(false);
  });

  it("has the last 20, newest first, each kind by itself", async () => {
    const kept = createMemoryStore();
    for (let at = 1; at <= 22; at += 1) await keepSent(kept, "slack", { text: String(at) }, new Date(0));
    const all = await readSent(kept, "slack");
    expect(all).toHaveLength(20);
    expect(all[0]).toEqual({ text: "22", at: "1970-01-01T00:00:00.000Z" });
    expect(await readSent(kept, "email")).toEqual([]);
  });
});

describe("GET /api/dev/sent", () => {
  it("answers 404 on a deployed Worker, also when something is there", async () => {
    const kept = createMemoryStore();
    store.now = kept;
    await keepSent(kept, "slack", { text: "hello" });
    for (const now of [{}, { DEV_OUTBOX: "1", BETTER_AUTH_URL: "https://platform.example" }]) {
      env.now = now;
      const response = await GET();
      expect([response.status, await response.text()]).toEqual([404, "Not found"]);
    }
  });

  it("shows them on your own computer, and says so when there are none", async () => {
    env.now = { ...LOCAL, LOCAL_SIGN_IN: "", DEV_OUTBOX: "1" };
    store.now = createMemoryStore();
    expect((await GET()).status).toBe(404);
    await keepSent(store.now as ReturnType<typeof createMemoryStore>, "email", { subject: "hello" });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(JSON.parse(await response.text())).toMatchObject({ slack: [], email: [{ subject: "hello" }] });
  });
});
