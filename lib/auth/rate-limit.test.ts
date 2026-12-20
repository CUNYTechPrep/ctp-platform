import { describe, expect, it } from "vitest";
import { MAGIC_LINK_EMAIL_RULE, MAGIC_LINK_IP_RULE, consumeRateLimit, createMemoryStore, hashKeyPart, type KeyValueStore } from "./rate-limit";

describe("consumeRateLimit", () => {
  it("allows the first five requests in the window and refuses the sixth", async () => {
    const store = createMemoryStore();
    const key = "rl:magic-link:email:test";
    const results = [];
    for (let i = 0; i < 6; i += 1) {
      results.push((await consumeRateLimit(store, key, MAGIC_LINK_EMAIL_RULE)).allowed);
    }
    expect(results).toEqual([true, true, true, true, true, false]);
  });

  it("reports the window as the retry hint when refused", async () => {
    const store = createMemoryStore();
    const rule = { max: 1, windowSeconds: 900 };
    await consumeRateLimit(store, "k", rule);
    expect(await consumeRateLimit(store, "k", rule)).toEqual({ allowed: false, retryAfterSeconds: 900 });
  });

  it("keeps separate keys separate", async () => {
    const store = createMemoryStore();
    const rule = { max: 1, windowSeconds: 900 };
    expect((await consumeRateLimit(store, "a", rule)).allowed).toBe(true);
    expect((await consumeRateLimit(store, "b", rule)).allowed).toBe(true);
    expect((await consumeRateLimit(store, "a", rule)).allowed).toBe(false);
  });

  it("starts a new window after the TTL expires", async () => {
    let clock = 0;
    const store = createMemoryStore(() => clock);
    const rule = { max: 1, windowSeconds: 60 };
    expect((await consumeRateLimit(store, "k", rule)).allowed).toBe(true);
    expect((await consumeRateLimit(store, "k", rule)).allowed).toBe(false);
    clock += 61_000;
    expect((await consumeRateLimit(store, "k", rule)).allowed).toBe(true);
  });

  it("does not count refused requests, so abuse cannot extend the window", async () => {
    let clock = 0;
    const store = createMemoryStore(() => clock);
    const rule = { max: 1, windowSeconds: 60 };
    await consumeRateLimit(store, "k", rule);
    clock += 30_000;
    await consumeRateLimit(store, "k", rule); // refused, not stored
    clock += 31_000; // 61s after the only counted request
    expect((await consumeRateLimit(store, "k", rule)).allowed).toBe(true);
  });
});

describe("hashKeyPart", () => {
  it("returns a 64 character hex digest that does not contain the input", async () => {
    const digest = await hashKeyPart("ana@example.com");
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toContain("example");
    expect(await hashKeyPart("ana@example.com")).toBe(digest);
  });
});

describe("consumeRateLimit under concurrency", () => {
  it("admits exactly the allowed number when requests race on the memory store", async () => {
    const store = createMemoryStore();
    const rule = { max: 5, windowSeconds: 900 };
    const results = await Promise.all(Array.from({ length: 10 }, () => consumeRateLimit(store, "race", rule)));
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
  });
});

describe("createMemoryStore size bound", () => {
  it("evicts the oldest entry once the cap is reached", async () => {
    const store = createMemoryStore(() => 0, { maxEntries: 2 });
    await store.put("a", "1", 600);
    await store.put("b", "1", 600);
    await store.put("c", "1", 600);
    expect(await store.get("a")).toBeNull();
    expect(await store.get("b")).toBe("1");
    expect(await store.get("c")).toBe("1");
  });

  it("drops expired entries before evicting live ones", async () => {
    let clock = 0;
    const store = createMemoryStore(() => clock, { maxEntries: 2 });
    await store.put("expired", "1", 10);
    await store.put("live", "1", 600);
    clock += 20_000;
    await store.put("new", "1", 600);
    expect(await store.get("live")).toBe("1");
    expect(await store.get("new")).toBe("1");
  });

  it("keeps the map at the cap however many keys arrive", async () => {
    const store = createMemoryStore(() => 0, { maxEntries: 50 });
    for (let i = 0; i < 500; i += 1) await store.put(`k${i}`, "1", 600);
    let present = 0;
    for (let i = 0; i < 500; i += 1) if ((await store.get(`k${i}`)) !== null) present += 1;
    expect(present).toBe(50);
  });
});

describe("consumeRateLimit with a failing store", () => {
  const failingWrites: KeyValueStore = {
    async get() {
      return null;
    },
    async put() {
      throw new Error("KV put throttled");
    },
  };

  it("refuses with a short retry hint when the counter cannot be written, instead of throwing", async () => {
    const decision = await consumeRateLimit(failingWrites, "k", MAGIC_LINK_IP_RULE);
    expect(decision).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  it("refuses when the counter cannot be read", async () => {
    const failingReads: KeyValueStore = {
      async get() {
        throw new Error("KV get failed");
      },
      async put() {},
    };
    expect(await consumeRateLimit(failingReads, "k", MAGIC_LINK_IP_RULE)).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });
});
