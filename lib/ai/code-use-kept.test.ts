// The keys of one router are never shown to someone whose settings have another one, or none.

import { afterEach, expect, it, vi } from "vitest";

import { getCodeUse } from "./classroom-router-usage";

const { settings } = vi.hoisted(() => ({ settings: { now: {} as Record<string, string> } }));
vi.mock("../env", async (original) => ({ ...(await original<object>()), readRuntimeEnv: async () => settings.now }));
afterEach(() => vi.unstubAllGlobals());

it("doesn't keep an answer for settings without that router", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ keys: [] }));
  settings.now = { CLASSROOM_ROUTER_USAGE_URL: "https://router.example/admin/keys", CLASSROOM_ROUTER_USAGE_TOKEN: "made-up" };
  expect(await getCodeUse()).toMatchObject({ state: "ok" });
  settings.now = {};
  expect(await getCodeUse()).toEqual({ state: "off" });
});
