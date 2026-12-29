import { afterEach, expect, it, vi } from "vitest";

import { readCounts, readFlagCounts } from "../observability/read-counts";
import { sampleFlagUses } from "../observability/sample";
import { countFlag } from "../observability/usage";
import { FLAGS } from "./flag-list";
import { LOCKED_FLAGS } from "./locked-flags";
import { FLAG_KEY, flagChangeSchema, isForAll, rolloutInWords, type Rollout } from "./flag-rollout";

const log = vi.spyOn(console, "error").mockImplementation(() => {});
afterEach(() => log.mockClear());

it("lists each flag with a name it can have and what it turns on, also the locked ones", () => {
  for (const [key, turnsOn] of Object.entries(FLAGS)) {
    expect(key).toMatch(FLAG_KEY);
    expect(turnsOn.trim().length, key).toBeGreaterThan(9);
    expect(turnsOn.length, key).toBeLessThanOrEqual(200);
  }
  expect(Object.keys(FLAGS)).toEqual(expect.arrayContaining([...LOCKED_FLAGS]));
});

it("says who gets a flag", () => {
  const words = (more: Partial<Rollout>) => rolloutInWords({ enabled: true, percent: 100, roles: [], ...more });
  expect([words({}), words({ enabled: false }), words({ percent: 25 }), words({ roles: ["FELLOW", "TA"] }), words({ roles: ["STAFF"], percent: 50 })]).toEqual(["Everyone", "Off", "25% of everyone", "Fellow and TA", "Staff, 50%"]);
  expect(isForAll({ enabled: true, percent: 100, roles: ["STAFF"] })).toBe(false);
});

it("takes a share from 1 to 100 and roles we know, and only the key to turn one off", () => {
  const seen = "2027-03-01T12:00:00.000Z";
  expect(flagChangeSchema.parse({ key: "a_flag", percent: 10, roles: ["TA", "FELLOW", "TA"], seen })).toEqual({ key: "a_flag", percent: 10, roles: ["FELLOW", "TA"], seen });
  expect(flagChangeSchema.parse({ key: "a_flag", off: true })).toEqual({ key: "a_flag", off: true });
  for (const wrong of [{ percent: 0 }, { percent: 101 }, { percent: 1.5 }, { roles: ["ADMIN"] }, { seen: "" }, { off: false }, { key: "A flag" }]) expect(flagChangeSchema.safeParse({ key: "a_flag", percent: 10, roles: [], seen, ...wrong }).success, JSON.stringify(wrong)).toBe(false);
  expect(flagChangeSchema.safeParse({ key: "a_flag", percent: 10, roles: [], seen: null }).success).toBe(true);
  expect(flagChangeSchema.safeParse({ key: "a_flag", percent: 10, roles: [] }).success).toBe(false);
});

it("counts a check as on or off, and nothing else", () => {
  const writeDataPoint = vi.fn();
  countFlag({ writeDataPoint }, "a_flag", true);
  expect(writeDataPoint.mock.calls).toEqual([[{ indexes: ["a_flag"], blobs: ["a_flag", "flag", "", "on"], doubles: [0] }]]);
  expect(() => countFlag(undefined, "a_flag", true)).not.toThrow();
  expect(() => countFlag({ writeDataPoint: () => { throw new Error("full"); } }, "a_flag", true)).not.toThrow();
});

it("reads those counts apart from the pages and changes", async () => {
  const env = { WORKER_NAME: "ctp-platform-staging", CLOUDFLARE_ANALYTICS_ACCOUNT_ID: "0".repeat(32), CLOUDFLARE_ANALYTICS_TOKEN: "made-up" };
  const asked: string[] = [];
  const cloudflare = (data: object[]) => (async (_url: string, init: RequestInit) => { asked.push(String(init.body)); return Response.json({ data }); }) as unknown as typeof fetch;
  expect(await readFlagCounts(env, 7, cloudflare([{ day: "2027-03-15", key: "a_flag", result: "on", total: "12" }]))).toEqual({ state: "ok", uses: [{ day: "2027-03-15", key: "a_flag", on: true, count: 12 }] });
  await readCounts(env, 7, cloudflare([]));
  expect(asked.map((query) => /blob2 !?= 'flag'/.exec(query)?.[0])).toEqual(["blob2 = 'flag'", "blob2 != 'flag'", "blob2 != 'flag'"]);
  expect(await readFlagCounts({}, 7)).toEqual({ state: "off" });
  expect(await readFlagCounts(env, 7, (async () => new Response("no", { status: 500 })) as unknown as typeof fetch)).toEqual({ state: "unavailable" });
});

it("makes up numbers that fit the rollout", () => {
  expect(sampleFlagUses(["2027-03-15"], "a_flag", 0).every(({ on }) => !on)).toBe(true);
  expect(sampleFlagUses(["2027-03-15"], "a_flag", 100).every(({ on }) => on)).toBe(true);
});
