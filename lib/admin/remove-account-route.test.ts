// Who gets through the door of the route. What it does is in remove-account-db.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/admin/people/remove/route";
import { ROLES, type Role } from "@/lib/roles";

const { session, removeAccount, endPartnerKeys } = vi.hoisted(() => ({ session: { roles: null as string[] | null }, removeAccount: vi.fn(), endPartnerKeys: vi.fn() }));
vi.mock("@/lib/auth/runtime", () => ({ withAuth: (answer: (...parts: unknown[]) => unknown) => answer({}, {}, { config: {}, kv: null }) }));
vi.mock("@/lib/auth/session", () => ({ loadSession: async () => session.roles && { user: { id: "me", roles: session.roles, staffRoles: ["ADMIN"], extraPermissions: [] } } }));
vi.mock("@/lib/avatars/runtime", () => ({ avatarStoreFromEnv: async () => null }));
vi.mock("@/lib/ai/brought-backends", async (original) => ({ ...(await original<object>()), deleteBroughtOf: async () => {} }));
vi.mock("@/lib/ai/end-partner-keys", () => ({ endPartnerKeys }));
vi.mock("@/lib/admin/remove-account", async (original) => ({ ...(await original<object>()), removeAccount }));

const ORIGIN = "https://platform.example";
const send = (roles: Role[] | null, body: unknown = { userId: "ana", note: " Asked us to " }, origin = ORIGIN) => {
  session.roles = roles;
  return POST(new Request(`${ORIGIN}/api/admin/people/remove`, { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
};

beforeEach(() => endPartnerKeys.mockReset());
beforeEach(() => removeAccount.mockReset().mockResolvedValue({ ok: true, pictureLeft: false }));

describe("POST /api/admin/people/remove", () => {
  it("is for staff only. A TA has no Staff role, so they're refused too", async () => {
    expect((await send(null)).status).toBe(401);
    for (const role of ROLES.filter((each) => each !== "STAFF")) expect((await send([role])).status).toBe(403);
    expect((await send(["STAFF"], undefined, "https://elsewhere.example")).status).toBe(403);
    expect(removeAccount).not.toHaveBeenCalled();
    expect((await send(["ALUMNI", "STAFF"])).status).toBe(200);
    expect(removeAccount).toHaveBeenCalledWith({}, expect.anything(), { actorId: "me", userId: "ana", note: "Asked us to" });
  });

  it("takes one person and nothing else", async () => {
    for (const body of [{}, { userId: "", note: "Asked us to" }, { userId: "ana" }, { userId: "ana", note: "." }, { userId: "ana", note: "Asked us to", actorId: "someone" }, null]) expect((await send(["STAFF"], body)).status).toBe(422);
    expect(removeAccount).not.toHaveBeenCalled();
  });

  it("passes on why the account is still open", async () => {
    removeAccount.mockResolvedValue({ ok: false, status: 502, message: "The account is still open." });
    const response = await send(["STAFF"]);
    expect([response.status, await response.json()]).toEqual([502, { error: "unavailable", message: "The account is still open." }]);
    expect(endPartnerKeys).not.toHaveBeenCalled();
  });

  it("ends their keys at partners once the account is closed, also when something after that failed", async () => {
    await send(["STAFF"]);
    removeAccount.mockResolvedValue({ ok: false, status: 502, left: true, message: "The account is closed. But something else didn't work." });
    expect((await send(["STAFF"])).status).toBe(502);
    expect(endPartnerKeys).toHaveBeenCalledTimes(2);
  });
});
