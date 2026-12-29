import { beforeEach, expect, it, vi } from "vitest";

import type { Permission, StaffRole } from "../permissions";
import type { Role } from "../roles";
import { openDashboard } from "./access";

const now = vi.hoisted(() => ({ user: null as object | null, dropped: false, teaches: false }));
vi.mock("next/navigation", () => ({ forbidden: () => { throw new Error("403"); } }));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => { if (!now.user) throw new Error("sign in"); return { user: now.user }; },
  withViewer: async (ask: (session: null, db: null) => unknown) => ask(null, null),
}));
vi.mock("@/lib/cohorts/dropped", () => ({ isDroppedOut: async () => now.dropped, teachesOrHelpsNow: async () => now.teaches }));

const as = (roles: Role[], staffRoles: StaffRole[] = [], extraPermissions: Permission[] = []) => { now.user = { id: "someone", roles, staffRoles, extraPermissions }; return openDashboard("/platform"); };
beforeEach(() => Object.assign(now, { user: null, dropped: false, teaches: false }));

it("is open to every fellow, and to staff who have the permission", async () => {
  await expect(as(["FELLOW"])).resolves.toBeDefined();
  await expect(as(["STAFF"], ["ADMIN"])).resolves.toBeDefined();
  await expect(as(["STAFF"], [], ["platform.view"])).resolves.toBeDefined();
  await expect(as(["STAFF"], [], ["flags.manage"])).resolves.toBeDefined();
});

it("is open to a TA or an instructor who has a section now", async () => {
  now.teaches = true;
  for (const role of ["TA", "INSTRUCTOR"] as Role[]) await expect(as([role]), role).resolves.toBeDefined();
  // A fellow who was dropped and is a TA in another cohort.
  now.dropped = true;
  await expect(as(["FELLOW", "TA"])).resolves.toBeDefined();
});

it("is closed to everyone else, also a TA or an instructor without a section", async () => {
  await expect(openDashboard("/platform")).rejects.toThrow("sign in");
  for (const role of ["MENTOR", "ALUMNI", "EPL_PARTNER", "RECRUITER", "GUEST", "TA", "INSTRUCTOR"] as Role[]) await expect(as([role]), role).rejects.toThrow("403");
  await expect(as(["STAFF"], ["WEB_DEV", "PROGRAM"])).rejects.toThrow("403");
});

it("is closed to a fellow who was dropped, also with another role", async () => {
  now.dropped = true;
  await expect(as(["FELLOW"])).rejects.toThrow("403");
  await expect(as(["FELLOW", "MENTOR"])).rejects.toThrow("403");
});
