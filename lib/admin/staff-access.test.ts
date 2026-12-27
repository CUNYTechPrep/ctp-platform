import { describe, expect, it } from "vitest";

import { StaffRole as PrismaStaffRole } from "../../generated/prisma/enums";
import { ADMIN_ONLY, ALL_PERMISSIONS, can, canLookAfter, permissionsOf, STAFF_ROLES, type StaffAccess, type StaffRole, type Who } from "../permissions";
import { accessProblem, LAST_ADMIN, NEEDS_SOMEONE_ELSE } from "./staff-access";

const has = (...staffRoles: StaffRole[]): StaffAccess => ({ staffRoles, extraPermissions: [] });
const staff = (...staffRoles: StaffRole[]): Who => ({ roles: ["STAFF"], ...has(...staffRoles) });
const change = (actor: Who, from: StaffAccess, to: StaffAccess, more: { isSelf?: boolean; otherAdmins?: number } = {}) => accessProblem({ actor, from, to, isSelf: false, otherAdmins: 1, ...more });

it("has the staff roles of the database", () => expect(Object.keys(PrismaStaffRole)).toEqual([...STAFF_ROLES]));

describe("what staff roles add up to", () => {
  it("is everything for the three that today's staff have", () => expect([...permissionsOf(staff("ADMIN", "WEB_DEV", "DATA_SCIENCE"))].sort()).toEqual([...ALL_PERMISSIONS].sort()));
  it("is nothing without the Staff role", () => {
    for (const roles of [["FELLOW"], ["EPL_PARTNER"], ["ALUMNI", "MENTOR"], []] as const) expect(permissionsOf({ roles, ...has("ADMIN", "WEB_DEV") }).size).toBe(0);
    expect(can(null, "admin.open")).toBe(false);
  });
  it("ignores a stored extra that only an Admin can have", () => {
    for (const permission of ADMIN_ONLY) expect(can({ ...staff("WEB_DEV"), extraPermissions: [permission] }, permission)).toBe(false);
    expect(can({ ...staff("WEB_DEV"), extraPermissions: ["people.fellows"] }, "people.fellows")).toBe(true);
  });
});

describe("an Admin who is web dev staff and not data science staff", () => {
  const me = staff("ADMIN", "WEB_DEV");
  it("gives and takes everyone else's staff roles, data science included", () => {
    expect(change(me, has(), has("DATA_SCIENCE"))).toBeNull();
    expect(change(me, has("DATA_SCIENCE"), has())).toBeNull();
    expect(change(me, has(), has("ADMIN"))).toBeNull();
  });
  it("can't touch a data science fellow", () => {
    expect(can(me, "data_science.fellows")).toBe(false);
    expect(canLookAfter(me, [["DATA_SCIENCE"]])).toBe(false);
    expect(canLookAfter(me, [["WEB_DEV"], ["DATA_SCIENCE"]])).toBe(false);
    // Data science now, and web dev in the semester that comes next.
    expect(canLookAfter(me, [["DATA_SCIENCE", "WEB_DEV"]])).toBe(true);
    expect(canLookAfter(me, [[], ["DATA_SCIENCE"]])).toBe(false);
    expect(canLookAfter(me, [["WEB_DEV"]])).toBe(true);
    expect(canLookAfter(me, [])).toBe(true);
    expect(canLookAfter(me, [[]])).toBe(true);
  });
  it("can't give themselves data science, in a role or as one permission", () => {
    expect(change(me, me, has("ADMIN", "WEB_DEV", "DATA_SCIENCE"), { isSelf: true })).toBe(NEEDS_SOMEONE_ELSE);
    expect(change(me, me, { staffRoles: ["ADMIN", "WEB_DEV"], extraPermissions: ["data_science.fellows"] }, { isSelf: true })).toBe(NEEDS_SOMEONE_ELSE);
  });
  it("can give up a role of their own, but not as the last Admin", () => {
    expect(change(me, me, has("ADMIN"), { isSelf: true, otherAdmins: 0 })).toBeNull();
    expect(change(me, me, has("WEB_DEV"), { isSelf: true, otherAdmins: 0 })).toBe(LAST_ADMIN);
    expect(change(me, me, has("WEB_DEV"), { isSelf: true, otherAdmins: 1 })).toBeNull();
  });
});

describe("someone who may add and remove web dev staff", () => {
  const lead: Who = { ...staff("WEB_DEV"), extraPermissions: ["web_dev.staff"] };
  it("does that", () => {
    expect(change(lead, has(), has("WEB_DEV"))).toBeNull();
    expect(change(lead, has("WEB_DEV", "PROGRAM"), has("PROGRAM"))).toBeNull();
  });
  it("can't touch anything else, or pass managing on", () => {
    for (const role of ["ADMIN", "DATA_SCIENCE", "PROGRAM", "COHORT_MANAGER"] as const) {
      expect(change(lead, has(), has(role)), role).not.toBeNull();
      expect(change(lead, has(role), has()), role).not.toBeNull();
    }
    expect(change(lead, has(), { staffRoles: [], extraPermissions: ["web_dev.staff"] })).not.toBeNull();
    expect(change(lead, has(), has("WEB_DEV", "DATA_SCIENCE"))).not.toBeNull();
  });
});

it("refuses staff who may not manage anyone, and extras that only an Admin has", () => {
  for (const role of ["WEB_DEV", "DATA_SCIENCE", "PROGRAM", "COHORT_MANAGER"] as const) expect(change(staff(role), has(), has("WEB_DEV")), role).toBe("Only an Admin can change staff roles.");
  for (const permission of ADMIN_ONLY) expect(change(staff("ADMIN"), has(), { staffRoles: [], extraPermissions: [permission] })).not.toBeNull();
});
