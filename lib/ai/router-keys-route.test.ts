// Moving a key to someone else asks the router again, because the list that the pages use can be a minute old.

import { beforeEach, expect, it, vi } from "vitest";

import { POST } from "@/app/api/admin/router-keys/route";

import type { CodeUse, ModelKey } from "./code-use";

const { link, uses } = vi.hoisted(() => ({ link: vi.fn(), uses: { kept: {} as unknown, now: {} as unknown } }));
type Answer = (context: object) => unknown;
vi.mock("@/lib/admin/staff-request", () => ({ withPermission: (_: Request, __: unknown, answer: Answer) => answer({ db: { routerKey: { findUnique: async () => ({ userId: "ana", teamId: null }) } }, actorId: "me", who: {} }) }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<object>()), readRuntimeEnv: async () => ({}) }));
vi.mock("@/lib/admin/scope", async (original) => ({ ...(await original<object>()), routerKeyRefusal: async () => null, newHolderRefusal: async () => null }));
vi.mock("@/lib/ai/classroom-router-usage", async (original) => ({ ...(await original<object>()), getCodeUse: async () => uses.kept, readCodeUse: async () => uses.now }));
vi.mock("@/lib/ai/router-keys", async (original) => ({ ...(await original<object>()), linkKey: link }));

const first: ModelKey = { id: "0000000a", name: "models-1" };
const list = (...models: ModelKey[]): CodeUse => ({ state: "ok", sharing: true, keys: [], models });
const move = () => POST(new Request("https://platform.example/api/admin/router-keys", { method: "POST", body: JSON.stringify({ routerId: first.id, kind: "MODELS", userId: "ben" }) }));

beforeEach(() => link.mockReset().mockResolvedValue({ ok: true }));

it("goes by what the router says now", async () => {
  // They made a second key a moment ago, and it shares the limits of the first.
  [uses.kept, uses.now] = [list(first), list(first, { id: "0000000b", name: "models-2", shares: first.id })];
  const response = await move();
  expect(response.status).toBe(409);
  expect(((await response.json()) as { message: string }).message).toContain("shares its limits");
  expect(link).not.toHaveBeenCalled();
});

it("moves a key with limits of its own", async () => {
  [uses.kept, uses.now] = [{ state: "unavailable" }, list(first)];
  expect((await move()).status).toBe(200);
  expect(link).toHaveBeenCalledOnce();
});
