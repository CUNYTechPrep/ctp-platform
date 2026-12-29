import { beforeEach, expect, it, vi } from "vitest";

import type { Db } from "../auth/store";
import { forgetAnswers, keep, KEEP_MS, RETRY_MS } from "./keep";
import { openSources } from "./read";

beforeEach(forgetAnswers);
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
