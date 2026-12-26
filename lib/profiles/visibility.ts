// Who may view a profile. Pure TypeScript (no Prisma, no Better Auth) so the rule
// is unit tested in one place. Every read of a profile goes through this rule or
// through visibleProfilesWhere(), which must agree with it (see visibility.test.ts):
// the profile page, the directory query, the avatar route and the admin pages.
//
// Rule (docs/profiles.md):
// - The owner always sees their own profile.
// - STAFF sees every profile.
// - PUBLIC: anyone, including signed-out visitors and GUEST.
// - PLATFORM: signed-in users who are not GUEST.
// - PRIVATE: only the owner and staff.

import type { Role } from "../roles";

export const PROFILE_VISIBILITIES = ["PUBLIC", "PLATFORM", "PRIVATE"] as const;
export type ProfileVisibility = (typeof PROFILE_VISIBILITIES)[number];

export const VISIBILITY_LABELS: Record<ProfileVisibility, string> = {
  PUBLIC: "Public: anyone, including visitors who are not signed in",
  PLATFORM: "Platform: signed-in members (not guests)",
  PRIVATE: "Private: only you and CTP staff",
};

/** Short form for "Visible to: ..." on the owner's view. */
export const VISIBILITY_SHORT: Record<ProfileVisibility, string> = {
  PUBLIC: "anyone, including signed-out visitors",
  PLATFORM: "signed-in members (not guests)",
  PRIVATE: "only you and CTP staff",
};

/** The viewer: null for a signed-out visitor. */
export type Viewer = { userId: string; roles: readonly Role[] } | null;

export type ProfileOwner = { userId: string; visibility: ProfileVisibility };

export function canViewProfile(viewer: Viewer, profile: ProfileOwner): boolean {
  if (viewer && viewer.userId === profile.userId) return true;
  if (viewer?.roles.includes("STAFF")) return true;
  switch (profile.visibility) {
    case "PUBLIC":
      return true;
    case "PLATFORM":
      return viewer !== null && !viewer.roles.includes("GUEST");
    case "PRIVATE":
      return false;
  }
}

/**
 * The directory filter for a viewer, as a Prisma `where` on Profile. It is the
 * same rule as canViewProfile, written as a query. visibility.test.ts checks
 * the two agree for every viewer and visibility.
 */
export function visibleProfilesWhere(viewer: Viewer): {
  OR?: Array<{ visibility: { in: ProfileVisibility[] } } | { userId: string }>;
} {
  if (viewer?.roles.includes("STAFF")) return {};
  const visibilities: ProfileVisibility[] = ["PUBLIC"];
  if (viewer && !viewer.roles.includes("GUEST")) visibilities.push("PLATFORM");
  const clauses: Array<{ visibility: { in: ProfileVisibility[] } } | { userId: string }> = [
    { visibility: { in: visibilities } },
  ];
  if (viewer) clauses.push({ userId: viewer.userId });
  return { OR: clauses };
}

/**
 * Visibility for a new profile. Schema default is PLATFORM. Guests (demo-night
 * visitors and other unaffiliated sign-ins) start PRIVATE, so a guest's profile
 * is not shown to members until the guest chooses otherwise.
 */
export function defaultVisibilityFor(roles: readonly Role[]): ProfileVisibility {
  return roles.includes("GUEST") ? "PRIVATE" : "PLATFORM";
}
