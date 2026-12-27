import { describe, expect, it } from "vitest";

import { NO_EXTRAS, type GrantExtras } from "../invitations/extras";
import type { Permission, StaffRole, Who } from "../permissions";
import { ROLES, type Role } from "../roles";
import { grantRefusal, NO_TRACK, NOT_THEIRS, rolesToInvite } from "./scope";

const who = (staffRoles: StaffRole[], extraPermissions: Permission[] = [], roles: Role[] = ["STAFF"]): Who => ({ roles, staffRoles, extraPermissions });
const refusal = (from: Who, role: Role, extras: Partial<GrantExtras> = {}) => grantRefusal(from, { role, ...NO_EXTRAS, ...extras });
const webManager = who(["WEB_DEV"], ["web_dev.staff"]);

describe("what someone can put in an invitation", () => {
  it("is all of it for an Admin, and only an Admin picks staff roles and permissions", () => {
    const access = { staffRoles: ["COHORT_MANAGER" as const], extraPermissions: ["billing.view" as const] };
    expect(refusal(who(["ADMIN"]), "STAFF", { ...access, instructorTracks: ["WEB_DEV"], taTracks: ["DATA_SCIENCE"] })).toBeNull();
    for (const other of [who(["PROGRAM", "COHORT_MANAGER"]), webManager, who([])]) expect(refusal(other, "STAFF", access)).toBe(NOT_THEIRS);
  });

  it("is a track of their own for whoever manages its staff", () => {
    expect(refusal(webManager, "TA", { taTracks: ["WEB_DEV"] })).toBeNull();
    expect(refusal(webManager, "INSTRUCTOR", { instructorTracks: ["WEB_DEV"] })).toBeNull();
    expect(refusal(webManager, "TA", { taTracks: ["DATA_SCIENCE"] })).toBe(NOT_THEIRS);
    expect(refusal(webManager, "TA", { taTracks: ["WEB_DEV", "DATA_SCIENCE"] })).toBe(NOT_THEIRS);
    // Staff of the track, who don't manage its staff.
    expect(refusal(who(["WEB_DEV", "PROGRAM", "COHORT_MANAGER"]), "TA", { taTracks: ["WEB_DEV"] })).toBe(NOT_THEIRS);
  });

  it("has a track for the role itself", () => {
    expect(refusal(who(["ADMIN"]), "TA")).toBe(NO_TRACK);
    expect(refusal(who(["ADMIN"]), "INSTRUCTOR", { taTracks: ["WEB_DEV"] })).toBe(NO_TRACK);
  });

  it("goes only with the roles it's for", () => {
    for (const role of ROLES.filter((each) => each !== "STAFF")) expect(refusal(who(["ADMIN"]), role, { staffRoles: ["PROGRAM"], taTracks: role === "TA" ? ["WEB_DEV"] : [], instructorTracks: role === "INSTRUCTOR" ? ["WEB_DEV"] : [] }), role).toBe(NOT_THEIRS);
    for (const role of ["FELLOW", "MENTOR", "ALUMNI", "EPL_PARTNER"] as const) expect(refusal(who(["ADMIN"]), role, { taTracks: ["WEB_DEV"] }), role).toBe(NOT_THEIRS);
  });

  it("offers the roles they can give", () => {
    expect(rolesToInvite(webManager)).toEqual(["INSTRUCTOR", "TA"]);
    expect(rolesToInvite(who(["PROGRAM"]))).toEqual(["MENTOR", "ALUMNI", "EPL_PARTNER"]);
    expect(rolesToInvite(who(["ADMIN"]))).toEqual([...ROLES]);
    expect(rolesToInvite(who(["ADMIN"], [], ["INSTRUCTOR"]))).toEqual([]);
  });
});
