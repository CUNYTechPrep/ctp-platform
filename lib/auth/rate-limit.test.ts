import { describe, expect, it } from "vitest";
import { MAGIC_LINK_EMAIL_RULE, MAGIC_LINK_IP_RULE, consumeRateLimit, createMemoryStore, hashKeyPart, networkOf, type KeyValueStore } from "./rate-limit";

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

  it("reports what is left of the window as the retry hint when refused", async () => {
    const store = createMemoryStore(() => 0);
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

describe("networkOf", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["2001:DB8:1:2::9", "2001:db8:1:2::/64"],
    ["2001:db8::9", "2001:db8:0:0::/64"],
    ["2001:0db8:0001:0002::", "2001:db8:1:2::/64"],
    ["::1", "0:0:0:0::/64"],
  ])("counts %s as %s", (ip, network) => {
    expect(networkOf(ip)).toBe(network);
  });
});

describe("the window is fixed", () => {
  const rule = { max: 30, windowSeconds: 900 };

  /** KV as it is: it only reads and writes, and forgets nothing sooner than a minute. */
  function kvLike(now: () => number): KeyValueStore {
    const memory = createMemoryStore(now);
    return { get: memory.get, put: (key, value, ttl) => memory.put(key, value, Math.max(60, ttl)) };
  }

  it.each([
    ["memory", (now: () => number) => createMemoryStore(now)],
    ["KV", kvLike],
  ])("lets a steady line of people in, however long it goes on (%s)", async (_, make) => {
    let clock = 0;
    const store = make(() => clock);
    // One every 40 seconds for two hours. That is 23 in any window, so nobody is over the limit.
    for (let i = 0; i < 180; i += 1) {
      expect((await consumeRateLimit(store, "venue", rule, { now: () => clock })).allowed).toBe(true);
      clock += 40_000;
    }
  });

  it("opens again when the window ends, even while requests keep coming (KV)", async () => {
    let clock = 0;
    const store = kvLike(() => clock);
    const ask = () => consumeRateLimit(store, "k", { max: 2, windowSeconds: 900 }, { now: () => clock });
    await ask();
    clock = 890_000;
    await ask();
    expect(await ask()).toEqual({ allowed: false, retryAfterSeconds: 10 });
    clock = 900_001;
    expect((await ask()).allowed).toBe(true);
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
  const noWait = async () => {};
  const broken = (part: "get" | "put", times = Infinity): KeyValueStore => {
    const memory = createMemoryStore();
    let failed = 0;
    const fail = () => {
      if (failed >= times) return;
      failed += 1;
      throw new Error("KV throttled");
    };
    return {
      async get(key) {
        if (part === "get") fail();
        return memory.get(key);
      },
      async put(key, value, ttl) {
        if (part === "put") fail();
        return memory.put(key, value, ttl);
      },
    };
  };

  it.each(["get", "put"] as const)("refuses as busy, and does not throw, when %s keeps failing", async (part) => {
    expect(await consumeRateLimit(broken(part), "k", MAGIC_LINK_IP_RULE, { wait: noWait })).toEqual({ allowed: false, retryAfterSeconds: 1, busy: true });
  });

  it("tries again when two people at one venue write in the same second", async () => {
    expect(await consumeRateLimit(broken("put", 1), "k", MAGIC_LINK_IP_RULE, { wait: noWait })).toEqual({ allowed: true });
  });
});
