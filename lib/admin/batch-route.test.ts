// What the route for several people takes. What each change does is in people-batch-db.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/admin/people/batch/route";

import type { StaffRole } from "../permissions";
import { MOST_PEOPLE } from "./batch-words";

const { putInTrack, idsOf, as } = vi.hoisted(() => ({ putInTrack: vi.fn(async () => ({ ok: true, people: [] })), idsOf: vi.fn(), as: { roles: [] as string[] } }));
vi.mock("@/lib/admin/staff-request", () => ({ withPermission: (_: Request, __: unknown, answer: (context: object) => unknown) => answer({ db: { backendOwner: { count: async () => 0 } }, actorId: "me", who: { roles: ["STAFF"], staffRoles: as.roles, extraPermissions: [] } }) }));
vi.mock("@/lib/admin/batch", () => ({ putInTrack, putOnTeam: vi.fn(), setTeaching: vi.fn() }));
vi.mock("@/lib/admin/people", () => ({ idsOf }));
vi.mock("@/lib/admin/people-search", () => ({ peopleWhere: async () => ({}) }));

const send = async (people: object, { check = false, roles = ["DATA_SCIENCE"] }: { check?: boolean; roles?: StaffRole[] } = {}) => {
  as.roles = roles;
  const response = await POST(new Request(`https://platform.example/api/admin/people/batch${check ? "?check=1" : ""}`, { method: "POST", body: JSON.stringify({ what: "track", people, term: "SPRING", track: "DATA_SCIENCE" }) }));
  return response.status;
};
const filters = { q: "", track: "DATA_SCIENCE" };

describe("POST /api/admin/people/batch", () => {
  beforeEach(() => {
    putInTrack.mockClear();
    idsOf.mockReset().mockResolvedValue(["a", "b"]);
  });

  it("saves only for people by name, never for whoever fits a filter by then", async () => {
    expect(await send({ filters })).toBe(422);
    expect(putInTrack).not.toHaveBeenCalled();
    expect(await send({ filters }, { check: true })).toBe(200);
    expect(putInTrack).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ userIds: ["a", "b"], check: true }));
    expect(await send({ ids: ["a", "a", "c"] })).toBe(200);
    expect(putInTrack).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ userIds: ["a", "c"], check: false }));
  });

  it("refuses a filter that isn't theirs, instead of leaving it out", async () => {
    expect(await send({ filters }, { check: true, roles: ["PROGRAM"] })).toBe(403);
    expect(putInTrack).not.toHaveBeenCalled();
  });

  it("stops at too many, and at nobody", async () => {
    idsOf.mockResolvedValue(Array.from({ length: MOST_PEOPLE + 1 }, (_, index) => `p${index}`));
    expect(await send({ filters }, { check: true })).toBe(422);
    idsOf.mockResolvedValue([]);
    expect(await send({ filters }, { check: true })).toBe(409);
    expect(putInTrack).not.toHaveBeenCalled();
  });
});
