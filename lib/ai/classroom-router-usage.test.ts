import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readCodeUse } from "./classroom-router-usage";
import { isShared, monthQuota, perLimits } from "./code-use";

const env = { CLASSROOM_ROUTER_USAGE_URL: "https://router.example/admin/keys", CLASSROOM_ROUTER_USAGE_TOKEN: "made-up" };
const answers = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
let logged: string[] = [];

beforeEach(() => {
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...parts: unknown[]) => void logged.push(inspect(parts)));
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(logged.join()).not.toContain("made-up");
});

describe("readCodeUse", () => {
  it("takes the sums of the code keys, and nothing else the router says", async () => {
    const fetcher = answers({
      keys: [
        { id: "a1", name: "code-ana", scopes: ["code"], code_usd_used_this_month: 1.25, code_usd_per_month: 10, state: "active", created: "2027-01-01", expires: "2027-05-16T04:00:00.000Z", audio_credits_per_month: 4000 },
        { id: "b2", name: "team-alpha", scopes: ["generate"], state: "paused", code_usd_used_this_month: 0, code_usd_per_month: 10 },
      ],
    });
    expect(await readCodeUse(env, fetcher)).toEqual({ state: "ok", listed: ["a1", "b2"], keys: [{ id: "a1", name: "code-ana", used: 1.25, limit: 10, expires: "2027-05-16T04:00:00.000Z", can: ["code"] }], models: [{ id: "b2", name: "team-alpha", state: "paused", can: ["generate"] }] });
    expect(fetcher).toHaveBeenCalledWith(env.CLASSROOM_ROUTER_USAGE_URL, expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer made-up" }), redirect: "manual" }));
  });

  it("has the prompt limit of a key that reads prompts, and only a whole one", async () => {
    const promptWith = async (scopes: string[], prompt_tokens: unknown) => {
      const use = await readCodeUse(env, answers({ keys: [{ id: "a1", name: "x", scopes, code_usd_used_this_month: 1, code_usd_per_month: 8, prompt_tokens }] }));
      return use.state === "ok" ? [...use.keys, ...use.models][0]?.prompt : use;
    };
    expect(await promptWith(["code"], { limit: 60_000, own: null })).toEqual({ limit: 60_000, own: null });
    expect(await promptWith(["image", "generate"], { limit: 90_000, own: 90_000 })).toEqual({ limit: 90_000, own: 90_000 });
    expect(await promptWith(["image", "speak"], { limit: 60_000, own: null })).toBeUndefined();
    for (const wrong of [undefined, null, {}, { limit: "60000", own: null }, { limit: 60_000 }]) expect(await promptWith(["code"], wrong)).toBeUndefined();
  });

  describe("the parts of a key", () => {
    const budget = (used: number, limit: number | null, more = {}) => ({ used, limit, unit: "usd", period: "month", ...more });
    const budgets = { code: budget(1, 8), claude: budget(0.1, 0.8, { period: "hour" }), generate: budget(0.3, null), speak: budget(100, 9000, { unit: "credits" }), image: budget(0, 3), later: { anything: true } };
    const partsWith = async (scopes: string[], more: unknown = budgets) => {
      const use = await readCodeUse(env, answers({ keys: [{ id: "a1", name: "x", scopes, code_usd_used_this_month: 1, code_usd_per_month: 8, budgets: more }] }));
      return use.state === "ok" ? [...use.keys, ...use.models][0]?.parts : use;
    };

    it("are only the ones it works for, and Claude's hour with text or images", async () => {
      expect(await partsWith(["code"])).toEqual([{ name: "code", ...budgets.code }]);
      expect(await partsWith(["speak", "generate"])).toEqual([{ name: "claude", ...budgets.claude }, { name: "generate", ...budgets.generate }, { name: "speak", ...budgets.speak }]);
      expect(await partsWith(["later"])).toBeUndefined();
    });

    it("are missing, never made up, when the router leaves one out or says something else", async () => {
      for (const wrong of [null, "none", {}, { ...budgets, image: undefined }, { ...budgets, image: { used: 1, unit: "usd", period: "month" } }, { ...budgets, image: budget(0, 3, { unit: "tokens" }) }]) expect(await partsWith(["image", "speak"], wrong)).toBeUndefined();
    });
  });

  it("says which keys share their limits, and whether the router can do that", async () => {
    const keys = [{ id: "a1", name: "a", scopes: ["code"], code_usd_used_this_month: 4, code_usd_per_month: 10, state: "off" }, { id: "a2", name: "b", scopes: ["code"], code_usd_used_this_month: 4, code_usd_per_month: 10, shares: "a1" }, { id: "b1", name: "c", scopes: ["code"], code_usd_used_this_month: 1, code_usd_per_month: 10 }];
    const use = await readCodeUse(env, answers({ keys, shared_limits: true }));
    expect(use).toMatchObject({ state: "ok", sharing: true, keys: [{ id: "a1" }, { id: "a2", shares: "a1" }, { id: "b1" }] });
    if (use.state !== "ok") throw new Error("no answer");
    // Counted once, by one that works.
    expect(perLimits(use.keys, new Date()).map(({ id }) => id)).toEqual(["a2", "b1"]);
    expect(use.keys.map((key) => isShared(key, use.keys))).toEqual([true, true, false]);
    expect(await readCodeUse(env, answers({ keys }))).not.toHaveProperty("sharing");
  });

  it("is off without both settings, and sends the token only over https", async () => {
    const fetcher = answers({ keys: [] });
    for (const wrong of [{}, { ...env, CLASSROOM_ROUTER_USAGE_TOKEN: " " }, { ...env, CLASSROOM_ROUTER_USAGE_URL: "" }, { ...env, CLASSROOM_ROUTER_USAGE_URL: "http://router.example/admin/keys" }]) expect(await readCodeUse(wrong, fetcher)).toEqual({ state: "off" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("never turns trouble into zero", async () => {
    const broken = vi.fn<typeof fetch>(async () => Promise.reject(new Error("made-up")));
    for (const fetcher of [answers({}, 401), answers({ keys: "none" }), answers(null, 302), broken]) expect(await readCodeUse(env, fetcher)).toEqual({ state: "unavailable" });
    expect(await readCodeUse(env, answers({ keys: [{ id: "a1", name: "x", scopes: ["code"] }] }))).toEqual({ state: "ok", listed: ["a1"], keys: [], models: [] });
    // Nothing left to use is still a key. One without a list is something we don't know.
    expect(await readCodeUse(env, answers({ keys: [{ id: "a1", name: "x", scopes: [] }, { id: "a2", name: "y" }] }))).toEqual({ state: "ok", listed: ["a1", "a2"], keys: [], models: [{ id: "a1", name: "x", can: [] }] });
  });
});

describe("monthQuota", () => {
  it("goes over the calendar month in UTC, also in December", () => {
    const quota = monthQuota({ used: 6, limit: 10 }, new Date("2026-12-16T12:00:00Z"));
    expect([quota.start.toISOString(), quota.end.toISOString()]).toEqual(["2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"]);
    expect(quota.projected).toBeCloseTo(12);
    expect(quota.warning).toBe("on-pace");
  });
});
