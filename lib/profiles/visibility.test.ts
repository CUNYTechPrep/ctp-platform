import { describe, expect, it } from "vitest";

import type { Role } from "../roles";
import { ROLES } from "../roles";
import { canViewProfile, defaultVisibilityFor, visibleProfilesWhere, type ProfileVisibility, type Viewer } from "./visibility";

const OTHER = "user-other";
const OWNER = "user-owner";
const VISIBILITIES: ProfileVisibility[] = ["PUBLIC", "PLATFORM", "PRIVATE"];

const viewers: Array<{ name: string; viewer: Viewer }> = [
  { name: "signed out", viewer: null },
  ...ROLES.map((role) => ({ name: `${role} (other)`, viewer: { userId: OTHER, roles: [role] } as Viewer })),
  { name: "owner as GUEST", viewer: { userId: OWNER, roles: ["GUEST"] } },
  { name: "owner as FELLOW", viewer: { userId: OWNER, roles: ["FELLOW"] } },
];

/** Evaluates a visibleProfilesWhere() filter against one profile, as the database would. */
function matchesWhere(where: ReturnType<typeof visibleProfilesWhere>, profile: { userId: string; visibility: ProfileVisibility }) {
  if (!where.OR) return true;
  return where.OR.some((clause) =>
    "userId" in clause ? clause.userId === profile.userId : clause.visibility.in.includes(profile.visibility),
  );
}

describe("canViewProfile", () => {
  it.each<[string, Viewer, ProfileVisibility, boolean]>([
    ["signed-out visitor sees PUBLIC", null, "PUBLIC", true],
    ["signed-out visitor cannot see PLATFORM", null, "PLATFORM", false],
    ["signed-out visitor cannot see PRIVATE", null, "PRIVATE", false],
    ["guest sees PUBLIC", { userId: OTHER, roles: ["GUEST"] }, "PUBLIC", true],
    ["guest cannot see PLATFORM", { userId: OTHER, roles: ["GUEST"] }, "PLATFORM", false],
    ["guest cannot see PRIVATE", { userId: OTHER, roles: ["GUEST"] }, "PRIVATE", false],
    ["fellow sees PLATFORM", { userId: OTHER, roles: ["FELLOW"] }, "PLATFORM", true],
    ["recruiter sees PLATFORM", { userId: OTHER, roles: ["RECRUITER"] }, "PLATFORM", true],
    ["fellow cannot see PRIVATE", { userId: OTHER, roles: ["FELLOW"] }, "PRIVATE", false],
    ["partner cannot see PRIVATE", { userId: OTHER, roles: ["EPL_PARTNER"] }, "PRIVATE", false],
    ["staff sees PRIVATE", { userId: OTHER, roles: ["STAFF"] }, "PRIVATE", true],
    ["a mentor who is also staff sees PRIVATE", { userId: OTHER, roles: ["MENTOR", "STAFF"] }, "PRIVATE", true],
    ["staff sees PLATFORM", { userId: OTHER, roles: ["STAFF"] }, "PLATFORM", true],
    ["owner sees own PRIVATE", { userId: OWNER, roles: ["FELLOW"] }, "PRIVATE", true],
    ["owner who is a guest sees own PRIVATE", { userId: OWNER, roles: ["GUEST"] }, "PRIVATE", true],
    ["owner who is a guest sees own PLATFORM", { userId: OWNER, roles: ["GUEST"] }, "PLATFORM", true],
  ])("%s", (_name, viewer, visibility, expected) => {
    expect(canViewProfile(viewer, { userId: OWNER, visibility })).toBe(expected);
  });

  it("directory filter agrees with canViewProfile for every viewer, visibility and owner", () => {
    for (const { name, viewer } of viewers) {
      for (const visibility of VISIBILITIES) {
        for (const profileUserId of [OWNER, OTHER]) {
          const profile = { userId: profileUserId, visibility };
          const expected = canViewProfile(viewer, profile);
          expect(matchesWhere(visibleProfilesWhere(viewer), profile), `${name} / ${visibility} / owner=${profileUserId}`).toBe(expected);
        }
      }
    }
  });

  it("staff directory filter has no restriction", () => {
    expect(visibleProfilesWhere({ userId: OTHER, roles: ["STAFF"] })).toEqual({});
  });
});

describe("defaultVisibilityFor", () => {
  it("keeps guests private and gives every other role the platform default", () => {
    expect(defaultVisibilityFor(["GUEST"])).toBe("PRIVATE");
    for (const role of ROLES.filter((r): r is Exclude<Role, "GUEST"> => r !== "GUEST")) {
      expect(defaultVisibilityFor([role])).toBe("PLATFORM");
    }
  });
});
