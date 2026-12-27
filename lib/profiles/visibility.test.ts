import { describe, expect, it } from "vitest";

import { hiddenByDrop } from "../cohorts/dropped";
import { ROLES } from "../roles";
import { canViewProfile, visibleProfilesWhere, type ProfileOwner, type ProfileVisibility, type Viewer } from "./visibility";

const OTHER = "user-other";
const OWNER = "user-owner";
const VISIBILITIES: ProfileVisibility[] = ["PUBLIC", "PLATFORM", "PRIVATE"];

const viewers: Array<{ name: string; viewer: Viewer }> = [
  { name: "signed out", viewer: null },
  ...ROLES.map((role) => ({ name: `${role} (other)`, viewer: { userId: OTHER, roles: [role], dropped: false } as Viewer })),
  { name: "dropped fellow (other)", viewer: { userId: OTHER, roles: ["FELLOW"], dropped: true } },
  { name: "no role (other)", viewer: { userId: OTHER, roles: [], dropped: false } },
  { name: "owner without a role", viewer: { userId: OWNER, roles: [], dropped: false } },
  { name: "owner as FELLOW", viewer: { userId: OWNER, roles: ["FELLOW"], dropped: false } },
  { name: "dropped owner", viewer: { userId: OWNER, roles: ["FELLOW"], dropped: true } },
];

const now = new Date("2027-03-10T17:00:00Z");

/** Evaluates a visibleProfilesWhere() filter against one profile, as the database would. */
function matchesWhere(where: ReturnType<typeof visibleProfilesWhere>, profile: ProfileOwner) {
  if (!where.OR) return true;
  type Clause = { userId: string } | { visibility: { in: ProfileVisibility[] }; user: { NOT: unknown } };
  return (where.OR as Clause[]).some((clause) => {
    if ("userId" in clause) return clause.userId === profile.userId;
    // What hiddenByDrop() finds is in lib/cohorts/drop-db.test.ts.
    expect(clause.user).toEqual({ NOT: hiddenByDrop(now) });
    return clause.visibility.in.includes(profile.visibility) && !profile.dropped;
  });
}

describe("canViewProfile", () => {
  it.each<[string, Viewer, ProfileVisibility, boolean]>([
    ["signed-out visitor sees PUBLIC", null, "PUBLIC", true],
    ["signed-out visitor cannot see PLATFORM", null, "PLATFORM", false],
    ["signed-out visitor cannot see PRIVATE", null, "PRIVATE", false],
    ["someone without a role sees PUBLIC", { userId: OTHER, roles: [], dropped: false }, "PUBLIC", true],
    ["someone without a role cannot see PLATFORM", { userId: OTHER, roles: [], dropped: false }, "PLATFORM", false],
    ["someone without a role cannot see PRIVATE", { userId: OTHER, roles: [], dropped: false }, "PRIVATE", false],
    ["fellow sees PLATFORM", { userId: OTHER, roles: ["FELLOW"], dropped: false }, "PLATFORM", true],
    ["fellow cannot see PRIVATE", { userId: OTHER, roles: ["FELLOW"], dropped: false }, "PRIVATE", false],
    ["dropped fellow sees PUBLIC", { userId: OTHER, roles: ["FELLOW"], dropped: true }, "PUBLIC", true],
    ["dropped fellow cannot see PLATFORM", { userId: OTHER, roles: ["FELLOW"], dropped: true }, "PLATFORM", false],
    ["dropped fellow sees their own", { userId: OWNER, roles: ["FELLOW"], dropped: true }, "PRIVATE", true],
    ["partner cannot see PRIVATE", { userId: OTHER, roles: ["EPL_PARTNER"], dropped: false }, "PRIVATE", false],
    ["staff sees PRIVATE", { userId: OTHER, roles: ["STAFF"], dropped: false }, "PRIVATE", true],
    ["a mentor who is also staff sees PRIVATE", { userId: OTHER, roles: ["MENTOR", "STAFF"], dropped: false }, "PRIVATE", true],
    ["staff sees PLATFORM", { userId: OTHER, roles: ["STAFF"], dropped: false }, "PLATFORM", true],
    ["owner sees own PRIVATE", { userId: OWNER, roles: ["FELLOW"], dropped: false }, "PRIVATE", true],
  ])("%s", (_name, viewer, visibility, expected) => {
    expect(canViewProfile(viewer, { userId: OWNER, visibility, dropped: false })).toBe(expected);
  });

  it("a dropped fellow's profile is for them and staff, whatever they picked", () => {
    for (const visibility of VISIBILITIES) {
      const profile = { userId: OWNER, visibility, dropped: true };
      expect(viewers.filter(({ viewer }) => canViewProfile(viewer, profile)).map(({ name }) => name)).toEqual(["STAFF (other)", "owner without a role", "owner as FELLOW", "dropped owner"]);
    }
  });

  it("directory filter agrees with canViewProfile for every viewer, visibility and owner", () => {
    for (const { name, viewer } of viewers) {
      for (const visibility of VISIBILITIES) {
        for (const profileUserId of [OWNER, OTHER]) {
          for (const dropped of [false, true]) {
            const profile = { userId: profileUserId, visibility, dropped };
            expect(matchesWhere(visibleProfilesWhere(viewer, now), profile), `${name} / ${visibility} / owner=${profileUserId} / ${dropped}`).toBe(canViewProfile(viewer, profile));
          }
        }
      }
    }
  });

  it("staff directory filter has no restriction", () => {
    expect(visibleProfilesWhere({ userId: OTHER, roles: ["STAFF"], dropped: false }, now)).toEqual({});
  });
});
