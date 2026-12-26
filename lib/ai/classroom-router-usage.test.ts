import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readCodeUse } from "./classroom-router-usage";
import { monthQuota } from "./code-use";

const env = { CLASSROOM_ROUTER_USAGE_URL: "https://router.example/admin/keys", CLASSROOM_ROUTER_USAGE_TOKEN: "made-up" };
const answers = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
let logged: string[] = [];

beforeEach(() => {
  logged = [];
  vi.spyOn(console, "error").mockImplementation((line: string) => void logged.push(line));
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
    expect(await readCodeUse(env, fetcher)).toEqual({ state: "ok", keys: [{ id: "a1", name: "code-ana", used: 1.25, limit: 10, expires: "2027-05-16T04:00:00.000Z" }], models: [{ id: "b2", name: "team-alpha", state: "paused" }] });
    expect(fetcher).toHaveBeenCalledWith(env.CLASSROOM_ROUTER_USAGE_URL, expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer made-up" }), redirect: "manual" }));
  });

  it("is off without both settings, and sends the token only over https", async () => {
    const fetcher = answers({ keys: [] });
    for (const wrong of [{}, { ...env, CLASSROOM_ROUTER_USAGE_TOKEN: " " }, { ...env, CLASSROOM_ROUTER_USAGE_URL: "" }, { ...env, CLASSROOM_ROUTER_USAGE_URL: "http://router.example/admin/keys" }]) expect(await readCodeUse(wrong, fetcher)).toEqual({ state: "off" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("never turns trouble into zero", async () => {
    const broken = vi.fn<typeof fetch>(async () => Promise.reject(new Error("made-up")));
    for (const fetcher of [answers({}, 401), answers({ keys: "none" }), answers(null, 302), broken]) expect(await readCodeUse(env, fetcher)).toEqual({ state: "unavailable" });
    expect(await readCodeUse(env, answers({ keys: [{ id: "a1", name: "x", scopes: ["code"] }] }))).toEqual({ state: "ok", keys: [], models: [] });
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
