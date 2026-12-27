// Who may view a profile. No database here, so the rule is unit tested in one place. Every read of a profile goes through this rule or
// through visibleProfilesWhere(), which must agree with it (see visibility.test.ts):
// the profile page, the directory query, the avatar route and the admin pages.
//
// Rule (docs/profiles.md):
// - The owner always sees their own profile.
// - STAFF sees every profile.
// - PUBLIC: anyone, including signed-out visitors.
// - PLATFORM: members, so everyone who's signed in. An account without a role isn't (session.ts), and a fellow who
//   was dropped is no member either: they see what a signed-out visitor sees, and their own.
// - PRIVATE: only the owner and staff.
// - A fellow who was dropped: only the owner and staff, whatever they picked (lib/cohorts/dropped.ts).

import type { Prisma } from "../../generated/prisma/client";
import { hiddenByDrop } from "../cohorts/dropped";
import type { Role } from "../roles";
import { isOnStaff } from "../permissions";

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
export type Viewer = { userId: string; roles: readonly Role[]; /** They were dropped: isHiddenByDrop(). */ dropped: boolean } | null;

export type ProfileOwner = { userId: string; visibility: ProfileVisibility; /** They were dropped: isHiddenByDrop(). */ dropped: boolean };

/** Whether they see what's shared with members. */
export const isMember = (viewer: Viewer): boolean => viewer !== null && viewer.roles.length > 0 && !viewer.dropped;

export function canViewProfile(viewer: Viewer, profile: ProfileOwner): boolean {
  if (viewer && viewer.userId === profile.userId) return true;
  if (isOnStaff(viewer)) return true;
  if (profile.dropped) return false;
  switch (profile.visibility) {
    case "PUBLIC":
      return true;
    case "PLATFORM":
      return isMember(viewer);
    case "PRIVATE":
      return false;
  }
}

/**
 * The directory filter for a viewer, as a Prisma `where` on Profile. It is the
 * same rule as canViewProfile, written as a query. visibility.test.ts checks
 * the two agree for every viewer and visibility.
 */
export function visibleProfilesWhere(viewer: Viewer, now: Date): Prisma.ProfileWhereInput {
  if (isOnStaff(viewer)) return {};
  const visibilities: ProfileVisibility[] = ["PUBLIC"];
  if (isMember(viewer)) visibilities.push("PLATFORM");
  return { OR: [{ visibility: { in: visibilities }, user: { NOT: hiddenByDrop(now) } }, ...(viewer ? [{ userId: viewer.userId }] : [])] };
}
