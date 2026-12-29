import { beforeEach, expect, it, vi } from "vitest";

import type { Db } from "../auth/store";
import type { RuntimeEnv } from "../env";
import { samplesEnv } from "../staging/samples";
import { forgetAnswers, keep as keepBy, KEEP_MS, RETRY_MS } from "./keep";
import { openSources } from "./read";

beforeEach(forgetAnswers);
const keep = <Value extends { state: string }>(key: string, get: () => Promise<Value>, at: number) => keepBy(key, get, () => at);
const ok = () => vi.fn(async () => ({ state: "ok", at: Math.random() }));

it("asks once a minute for each thing", async () => {
  const get = ok();
  const first = await keep("a", get, 0);
  expect(await keep("a", get, KEEP_MS - 1)).toBe(first);
  await keep("b", get, 1);
  expect(get).toHaveBeenCalledTimes(2);
  expect(await keep("a", get, KEEP_MS)).not.toBe(first);
});

it("tries again soon after there was no answer, and always when it isn't connected", async () => {
  const none = vi.fn(async () => ({ state: "unavailable" }));
  await keep("a", none, 0);
  await keep("a", none, RETRY_MS - 1);
  expect(none).toHaveBeenCalledTimes(1);
  expect(await keep("a", ok(), RETRY_MS)).toMatchObject({ state: "ok" });
  const off = vi.fn(async () => ({ state: "off" }));
  await keep("b", off, 0);
  await keep("b", off, 1);
  expect(off).toHaveBeenCalledTimes(2);
});

it("waits the ten seconds from when there was no answer", async () => {
  let at = 0;
  const slow = vi.fn(async () => {
    at += 12_000;
    return { state: "unavailable" };
  });
  await keepBy("a", slow, () => at);
  at += RETRY_MS - 1;
  await keepBy("a", slow, () => at);
  expect(slow).toHaveBeenCalledTimes(1);
  at += 1;
  await keepBy("a", slow, () => at);
  expect(slow).toHaveBeenCalledTimes(2);
});

it("keeps an answer that came while another request got none", async () => {
  let fail: (answer: { state: string }) => void = () => {};
  const failing = keep("a", () => new Promise<{ state: string }>((done) => (fail = done)), 0);
  const good = await keep("a", ok(), 1);
  fail({ state: "unavailable" });
  expect(await failing).toBe(good);
  expect(await keep("a", ok(), 2)).toBe(good);
});

it("keeps nothing when it throws, and never more than a few", async () => {
  await expect(keep("a", async () => Promise.reject(new Error("no")), 0)).rejects.toThrow();
  const get = ok();
  for (let at = 0; at < 30; at++) await keep(`k${at}`, get, 0);
  await keep("k29", get, 1);
  expect(get).toHaveBeenCalledTimes(30);
  await keep("k0", get, 1);
  expect(get).toHaveBeenCalledTimes(31);
});

it("is what the dashboard reads through, apart for each number of days", async () => {
  const env = { WORKER_NAME: "ctp-platform-staging", CLOUDFLARE_ANALYTICS_ACCOUNT_ID: "0".repeat(32), CLOUDFLARE_ANALYTICS_TOKEN: "made-up-token" };
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ data: [] }));
  const open = (days: 7 | 30) => openSources({} as Db, env, days, new Date(), fetcher).counts();
  await open(7);
  const asked = fetcher.mock.calls.length;
  expect(asked).toBeGreaterThan(0);
  await open(7);
  expect(fetcher).toHaveBeenCalledTimes(asked);
  await open(30);
  expect(fetcher).toHaveBeenCalledTimes(asked * 2);
});

it("is apart for a made-up person on staging", async () => {
  const env: RuntimeEnv = { WORKER_NAME: "ctp-platform-staging", CLOUDFLARE_ANALYTICS_ACCOUNT_ID: "0".repeat(32), CLOUDFLARE_ANALYTICS_TOKEN: "made-up-token", DATABASE_URL: "postgresql://localhost/ctp", BETTER_AUTH_SECRET: "only-for-this-test" };
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ data: [], success: true, result: { calculations: [] } }));
  const read = async (from: RuntimeEnv) => {
    const { counts, problems } = openSources({} as Db, from, 7, new Date(), fetcher);
    return [(await counts()).state, (await problems()).state];
  };
  const own = await read(env);
  expect(own).toEqual(["ok", "ok"]);
  const asked = fetcher.mock.calls.length;
  // Their settings don't reach Cloudflare, so there's nothing for them, whatever is kept for someone real.
  expect(await read(await samplesEnv(env))).toEqual(["off", "off"]);
  expect(fetcher).toHaveBeenCalledTimes(asked);
  // Even with the same settings, each side asks for itself.
  await read({ ...env, IS_SAMPLE: "1" });
  expect(fetcher).toHaveBeenCalledTimes(asked * 2);
  expect(await read(env)).toEqual(own);
  expect(fetcher).toHaveBeenCalledTimes(asked * 2);
});
