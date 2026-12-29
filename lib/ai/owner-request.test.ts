// The routes that an EPL partner's own pages use: who gets in, and that a key sent here by mistake goes nowhere.

import { beforeEach, expect, it, vi } from "vitest";

import { POST as ticket } from "@/app/api/partner/backends/key/route";
import { DELETE as remove, PUT as change } from "@/app/api/partner/backends/route";

const { session, did } = vi.hoisted(() => ({ session: vi.fn(), did: vi.fn() }));
vi.mock("@/lib/auth/runtime", () => ({ withAuth: (answer: (auth: object, db: object) => unknown) => answer({}, {}) }));
vi.mock("@/lib/auth/session", () => ({ loadSession: session }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<object>()), readRuntimeEnv: async () => ({}) }));
vi.mock("@/lib/ai/end-partner-keys", () => ({ endPartnerKeys: async () => {} }));
vi.mock("@/lib/ai/brought-backends", async (original) => ({ ...(await original<object>()), askTicket: did, changeByOwner: did, deleteBrought: did }));

const send = (route: (request: Request) => Promise<Response>, body: object, origin = "https://platform.example") => route(new Request("https://platform.example/api/x", { method: "POST", headers: { origin, "sec-fetch-site": origin === "https://platform.example" ? "same-origin" : "cross-site" }, body: JSON.stringify(body) }));
const as = (...roles: string[]) => session.mockResolvedValue({ user: { id: "pat", roles } });
beforeEach(() => {
  did.mockReset().mockResolvedValue({ ok: true, ticket: "made-up", upload: "https://router.example/brought-key" });
  as("EPL_PARTNER");
});

const asked: [string, (request: Request) => Promise<Response>, object][] = [
  ["a new key", ticket, { action: "create", short: "acme", name: "Acme" }],
  ["the models", change, { short: "acme", offers: [] }],
  ["deleting", remove, { short: "acme" }],
];
it.each(asked)("%s is for an EPL partner on our own pages, and only on what's theirs", async (_, route, body) => {
  expect((await send(route, body)).ok).toBe(true);
  expect(did.mock.calls[0]).toContainEqual(expect.objectContaining({ ownerId: "pat" }));
  did.mockClear();
  expect((await send(route, { ...body, owner: "quinn" })).status).toBe(422);
  expect((await send(route, { ...body, ownerId: "quinn" })).status).toBe(422);
  expect((await send(route, body, "https://evil.example")).status).toBe(403);
  as("FELLOW", "STAFF");
  expect((await send(route, body)).status).toBe(403);
  session.mockResolvedValue(null);
  expect((await send(route, body)).status).toBe(401);
  expect(did).not.toHaveBeenCalled();
});

it("refuses a key that's sent here, and doesn't repeat it", async () => {
  for (const body of [{ action: "create", short: "acme", name: "Acme", key: "sk-made-up" }, { action: "create", short: "acme", name: "sk-made-up" }]) {
    const response = await send(ticket, body);
    expect(response.status).toBe(422);
    expect(await response.text()).not.toContain("sk-made-up");
  }
  expect(did).not.toHaveBeenCalled();
});
