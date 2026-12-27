// An older router saves a change that has ?check=1, so it's only asked when it surely knows what that means.

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { forgetRouter, refusalResponse, routerCanCheck } from "./router-answer";

const money = { value: 10, default: 10, set: false, max: 90, unit: "usd", period: "month" };
const calls: string[] = [];
function router(answers: Record<string, unknown>) {
  vi.stubGlobal("fetch", async (address: string, { method }: { method: string }) => {
    calls.push(`${method} ${new URL(address).pathname}`);
    const body = answers[new URL(address).pathname];
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 403 });
  });
}
beforeEach(() => {
  calls.length = 0;
  forgetRouter();
  vi.stubEnv("CLASSROOM_ROUTER_USAGE_URL", "https://router.example/admin/keys");
  vi.stubEnv("CLASSROOM_ROUTER_LIMITS_TOKEN", "made-up");
  vi.stubEnv("CLASSROOM_ROUTER_BACKENDS_TOKEN", "made-up");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  forgetRouter();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("doesn't ask an older router, and only reads to find out", async () => {
  router({ "/admin/limits": { limits: { code: money } } });
  expect(await routerCanCheck()).toBe(false);
  expect(calls).toEqual(["GET /admin/backends", "GET /admin/limits"]);
});

it("asks one that has the accounts, or the monthly limit for Claude", async () => {
  router({ "/admin/limits": { limits: { code: money, claude_month: money } } });
  expect(await routerCanCheck()).toBe(true);
  forgetRouter();
  router({ "/admin/backends": { backends: [], uses: { claude: "anthropic:main", claude_code: "anthropic:main", batch: "anthropic:main" } } });
  expect(await routerCanCheck()).toBe(true);
});

it("says which account a refusal is about", async () => {
  const over = [{ backend: "anthropic:abc", name: "Anthropic account abc", kind: "over" as const, keysTotal: 70, limit: 60, withFailover: 60, over: 10 }];
  const response = await refusalResponse({ ok: false, status: 409, message: "No.", over });
  expect([response.status, await response.json()]).toEqual([409, { error: "conflict", message: "No.", over }]);
  expect(await (await refusalResponse({ ok: false, status: 503, message: "No." })).json()).toEqual({ error: "unavailable", message: "No." });
});
