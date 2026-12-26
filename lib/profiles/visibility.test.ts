import { describe, expect, it } from "vitest";

import { ROLES } from "../roles";
import { canViewProfile, visibleProfilesWhere, type ProfileVisibility, type Viewer } from "./visibility";

const OTHER = "user-other";
const OWNER = "user-owner";
const VISIBILITIES: ProfileVisibility[] = ["PUBLIC", "PLATFORM", "PRIVATE"];

const viewers: Array<{ name: string; viewer: Viewer }> = [
  { name: "signed out", viewer: null },
  ...ROLES.map((role) => ({ name: `${role} (other)`, viewer: { userId: OTHER, roles: [role] } as Viewer })),
  { name: "no role (other)", viewer: { userId: OTHER, roles: [] } },
  { name: "owner without a role", viewer: { userId: OWNER, roles: [] } },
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
    ["someone without a role sees PUBLIC", { userId: OTHER, roles: [] }, "PUBLIC", true],
    ["someone without a role cannot see PLATFORM", { userId: OTHER, roles: [] }, "PLATFORM", false],
    ["someone without a role cannot see PRIVATE", { userId: OTHER, roles: [] }, "PRIVATE", false],
    ["fellow sees PLATFORM", { userId: OTHER, roles: ["FELLOW"] }, "PLATFORM", true],
    ["fellow cannot see PRIVATE", { userId: OTHER, roles: ["FELLOW"] }, "PRIVATE", false],
    ["partner cannot see PRIVATE", { userId: OTHER, roles: ["EPL_PARTNER"] }, "PRIVATE", false],
    ["staff sees PRIVATE", { userId: OTHER, roles: ["STAFF"] }, "PRIVATE", true],
    ["a mentor who is also staff sees PRIVATE", { userId: OTHER, roles: ["MENTOR", "STAFF"] }, "PRIVATE", true],
    ["staff sees PLATFORM", { userId: OTHER, roles: ["STAFF"] }, "PLATFORM", true],
    ["owner sees own PRIVATE", { userId: OWNER, roles: ["FELLOW"] }, "PRIVATE", true],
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
