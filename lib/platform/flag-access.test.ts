import { beforeEach, expect, it, vi } from "vitest";

import type { Permission, StaffRole } from "../permissions";
import type { Role } from "../roles";
import { flagAccess, withFlagChanger } from "./flag-access";

const now = vi.hoisted(() => ({ user: null as object | null, dropped: false }));
vi.mock("@/lib/auth/runtime", () => ({ withAuth: (run: (...all: unknown[]) => unknown) => run({}, {}, {}) }));
vi.mock("@/lib/auth/session", () => ({ loadSession: async () => now.user && { user: now.user } }));
vi.mock("@/lib/cohorts/dropped", () => ({ isDroppedOut: async () => now.dropped }));
beforeEach(() => Object.assign(now, { user: null, dropped: false }));

const someone = (roles: Role[], staffRoles: StaffRole[] = [], extraPermissions: Permission[] = []) => ({ id: "someone", roles, staffRoles, extraPermissions });
const access = (...who: Parameters<typeof someone>) => flagAccess(null as never, someone(...who) as never);
const ask = async (origin = "https://platform.example") => withFlagChanger(new Request("https://platform.example/api/admin/flags", { method: "PUT", headers: { origin, "sec-fetch-site": origin === "https://platform.example" ? "same-origin" : "cross-site" } }), async ({ all }) => Response.json({ all }));

it("lets fellows change what isn't locked, and staff with the permission everything", async () => {
  expect(await access(["FELLOW"])).toBe("unlocked");
  expect(await access(["STAFF"], ["ADMIN"])).toBe("all");
  expect(await access(["STAFF"], [], ["flags.manage"])).toBe("all");
});

it("lets nobody else, and no fellow who was dropped", async () => {
  for (const role of ["MENTOR", "ALUMNI", "EPL_PARTNER", "RECRUITER", "GUEST", "TA", "INSTRUCTOR"] as Role[]) expect(await access([role]), role).toBe("none");
  expect(await access(["STAFF"], ["WEB_DEV", "PROGRAM"])).toBe("none");
  now.dropped = true;
  expect(await access(["FELLOW"])).toBe("none");
});

it("checks each request", async () => {
  expect((await ask()).status).toBe(401);
  now.user = someone(["MENTOR"]);
  expect((await ask()).status).toBe(403);
  now.user = someone(["FELLOW"]);
  expect((await ask("https://other.example")).status).toBe(403);
  expect(await (await ask()).json()).toEqual({ all: false });
  now.user = someone(["STAFF"], ["ADMIN"]);
  expect(await (await ask()).json()).toEqual({ all: true });
});
