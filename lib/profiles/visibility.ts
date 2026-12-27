// Who may view a profile. Pure TypeScript (no Prisma, no Better Auth) so the rule
// is unit tested in one place. Every read of a profile goes through this rule or
// through visibleProfilesWhere(), which must agree with it (see visibility.test.ts):
// the profile page, the directory query, the avatar route and the admin pages.
//
// Rule (docs/profiles.md):
// - The owner always sees their own profile.
// - STAFF sees every profile.
// - PUBLIC: anyone, including signed-out visitors.
// - PLATFORM: everyone who's signed in. An account without a role isn't (session.ts).
// - PRIVATE: only the owner and staff.

import type { Role } from "../roles";
import { can } from "../permissions";

export const PROFILE_VISIBILITIES = ["PUBLIC", "PLATFORM", "PRIVATE"] as const;
export type ProfileVisibility = (typeof PROFILE_VISIBILITIES)[number];

export const VISIBILITY_LABELS: Record<ProfileVisibility, string> = {
  PUBLIC: "Public: anyone, including visitors who are not signed in",
  PLATFORM: "Platform: signed-in members",
  PRIVATE: "Private: only you and CTP staff",
};

/** Short form for "Visible to: ..." on the owner's view. */
export const VISIBILITY_SHORT: Record<ProfileVisibility, string> = {
  PUBLIC: "anyone, including signed-out visitors",
  PLATFORM: "signed-in members",
  PRIVATE: "only you and CTP staff",
};

/** The viewer: null for a signed-out visitor. */
export type Viewer = { userId: string; roles: readonly Role[] } | null;

export type ProfileOwner = { userId: string; visibility: ProfileVisibility };

export function canViewProfile(viewer: Viewer, profile: ProfileOwner): boolean {
  if (viewer && viewer.userId === profile.userId) return true;
  if (can(viewer, "profiles.all")) return true;
  switch (profile.visibility) {
    case "PUBLIC":
      return true;
    case "PLATFORM":
      return viewer !== null && viewer.roles.length > 0;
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
  if (can(viewer, "profiles.all")) return {};
  const visibilities: ProfileVisibility[] = ["PUBLIC"];
  if (viewer && viewer.roles.length > 0) visibilities.push("PLATFORM");
  const clauses: Array<{ visibility: { in: ProfileVisibility[] } } | { userId: string }> = [
    { visibility: { in: visibilities } },
  ];
  if (viewer) clauses.push({ userId: viewer.userId });
  return { OR: clauses };
}
