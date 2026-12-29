import { afterEach, describe, expect, it, vi } from "vitest";

import { readKeyUse, readRouterDays, readRouterUsage, type RouterDayRow } from "./router-usage";
import { sumUsed } from "./tokens";
import { graphOfDays } from "./usage-days";

const env = { CLASSROOM_ROUTER_USAGE_URL: "https://router.example/admin/keys", CLASSROOM_ROUTER_USAGE_TOKEN: "made-up-token" };
const row = (more: object) => ({ key: "a-key", key_id: "aaaaaaaa", model: "generate", requests: 2, tokens_in: 100, tokens_out: 10, est_usd: 1, ...more });
const read = async (answer: Response | Error, settings: Record<string, string> = env) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fetcher = vi.fn<typeof fetch>(async () => { if (answer instanceof Error) throw answer; return answer; });
  return { usage: await readRouterUsage(settings, 30, fetcher), fetcher, log };
};
const cached = async (more: object) => {
  const { usage } = await read(Response.json({ rows: [row(more)] }));
  if (usage.state !== "ok") throw new Error(usage.state);
  const { tokensCached, tokensStored, cachedOf } = usage.rows[0]!.used;
  return [tokensCached, tokensStored, cachedOf];
};

afterEach(() => vi.restoreAllMocks());

describe("readRouterUsage", () => {
  it("asks for the usage next to the list of keys, with the token in the header only", async () => {
    const { usage, fetcher } = await read(Response.json({ rows: [row({}), row({ model: "image", tokens_in: 0, tokens_out: 0 })] }));
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://router.example/admin/usage?days=30&by=key,model&limit=5000");
    expect(init).toMatchObject({ redirect: "manual", headers: { authorization: "Bearer made-up-token" } });
    // Without tokens there's nothing to show.
    expect(usage).toMatchObject({ state: "ok", more: false, rows: [{ keyId: "aaaaaaaa", keyName: "a-key", model: "generate", used: { requests: 2, tokensIn: 100, tokensOut: 10 } }] });
  });

  it("tells nothing cached from not reported", async () => {
    expect(await cached({ cached_read: 40, cached_read_of: 100, cached_write: 0, cached_write_of: 100 })).toEqual([40, 0, 100]);
    expect(await cached({ cached_read: null, cached_read_of: 0, cached_write: null, cached_write_of: 0 })).toEqual([null, null, 0]);
    // A router from before that says 0 for both.
    expect(await cached({ cached_read: 0, cached_write: 0 })).toEqual([null, null, 0]);
    expect(await cached({ cached_read: 40, cached_write: 0 })).toEqual([40, null, 0]);
    expect(await cached({})).toEqual([null, null, 0]);
  });

  it("is off without an address and a token, and never sends the token over plain http", async () => {
    for (const settings of [{}, { ...env, CLASSROOM_ROUTER_USAGE_TOKEN: "" }, { ...env, CLASSROOM_ROUTER_USAGE_URL: "http://router.example/admin/keys" }, { ...env, CLASSROOM_ROUTER_USAGE_URL: "https://router.example/other" }]) {
      const { usage, fetcher } = await read(Response.json({ rows: [] }), settings as Record<string, string>);
      expect(usage).toEqual({ state: "off" });
      expect(fetcher).not.toHaveBeenCalled();
    }
  });

  it("says that it's unavailable, and logs no more than the status", async () => {
    for (const answer of [new Response("a secret", { status: 503 }), Response.json({ rows: [row({ tokens_in: "a secret" })] }), new Error("a secret")]) {
      const { usage, log } = await read(answer);
      expect(usage).toEqual({ state: "unavailable" });
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/a secret|made-up-token/);
    }
  });
});

it("adds up what was reported, with the prompts it's about", () => {
  const used = (tokensCached: number | null, cachedOf: number) => ({ requests: 1, tokensIn: 100, tokensOut: 10, tokensCached, tokensStored: null, cachedOf, people: 0 });
  expect(sumUsed([used(50, 100), used(null, 0)])).toMatchObject({ requests: 2, tokensIn: 200, tokensCached: 50, cachedOf: 100, tokensStored: null });
});

describe("one key", () => {
  it("has its sums and the last day it was used, from a request for that key alone", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ rows: [row({ day: "2027-03-01" }), row({ day: "2027-03-09" }), row({ day: "2027-03-04" })] }));
    expect(await readKeyUse(env, "aaaaaaaa", fetcher)).toEqual({ requests: 6, tokens: 330, lastDay: "2027-03-09" });
    expect(String(fetcher.mock.calls[0]![0])).toContain("key=aaaaaaaa");
    expect(String(fetcher.mock.calls[0]![0])).toContain("days=30");
    await readKeyUse(env, "aaaaaaaa", fetcher, 90);
    expect(String(fetcher.mock.calls[1]![0])).toContain("days=90");
    expect(await readKeyUse(env, "aaaaaaaa", async () => Response.json({ rows: [] }))).toEqual({ requests: 0, tokens: 0, lastDay: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readKeyUse(env, "aaaaaaaa", async () => new Response("", { status: 500 }))).toBeNull();
  });
});

describe("each day", () => {
  it("asks for the days, and refuses an answer without them", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ rows: [row({ day: "2027-03-01" })] }));
    expect(await readRouterDays(env, 7, fetcher)).toMatchObject({ state: "ok", rows: [{ day: "2027-03-01", model: "generate", used: { tokensIn: 100 } }] });
    expect(fetcher.mock.calls[0]![0]).toBe("https://router.example/admin/usage?days=7&by=day,model&limit=5000");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readRouterDays(env, 7, async () => Response.json({ rows: [row({})] }))).toEqual({ state: "unavailable" });
  });

  it("has every day, and puts the smallest models together when there are many", () => {
    const now = new Date("2027-03-08T12:00:00Z");
    const used = (tokensIn: number) => ({ requests: 1, tokensIn, tokensOut: 1, tokensCached: null, tokensStored: null, cachedOf: 0, people: 0 });
    const rows: RouterDayRow[] = ["a", "b", "c", "d", "e", "f", "g"].map((model, index) => ({ day: "2027-03-02", model, used: used(70 - index * 10) }));
    const { parts, days } = graphOfDays(rows, 7, now);
    expect(days.map(({ day }) => day)).toEqual(["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05", "2027-03-06", "2027-03-07", "2027-03-08"]);
    expect(parts.map(({ name }) => name)).toEqual(["a", "b", "c", "d", "e", "Other models"]);
    expect(days[1]!.values).toEqual({ a: 71, b: 61, c: 51, d: 41, e: 31, "": 32 });
    expect(graphOfDays(rows.slice(0, 6), 7, now).parts.map(({ name }) => name)).toEqual(["a", "b", "c", "d", "e", "f"]);
  });
});
