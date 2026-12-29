// What someone may do on the platform beyond what every member can. Every staff check asks
// for one of these, and never for a role's name. A staff role is only a set of them, so who may
// do what is decided here and nowhere else (docs/permissions.md).
//
// "Staff" is all that fellows, partners, alums and mentors ever see. Which staff roles someone
// has is for staff only: never send it to a page of theirs.
//
// Homework has its own rules, by section: lib/homework/access.ts.

import type { Role } from "./roles";

export const PERMISSIONS = {
  "admin.open": "Open the admin pages",
  "people.view": "See everyone with an account",
  "people.others": "Invite mentors, alumni and partners, change their roles and remove their accounts",
  "people.fellows": "Invite and add fellows, and remove their accounts",
  "people.closed": "Read what's kept of a removed account",
  "cohorts.manage": "Add and finish cohorts, say who is in them, and drop fellows",
  "profiles.all": "See every profile, also private ones",
  "help.view": "See what AI help the fellows they manage used",
  "tokens.view": "See what the platform used, and the keys they manage",
  "use.everyone": "See what everyone used, whatever their track",
  "audit.view": "Read the audit log of the tracks and cohorts they manage",
  "audit.all": "Read the whole audit log",
  "web_dev.fellows": "Manage web dev fellows: badges, tracks and teams, and read their weekly entries",
  "web_dev.keys": "Create, link and stop the router keys of web dev fellows and teams",
  "web_dev.staff": "Manage web dev staff, instructors and TAs",
  "data_science.fellows": "Manage data science fellows: badges, tracks and teams, and read their weekly entries",
  "data_science.keys": "Create, link and stop the router keys of data science fellows and teams",
  "data_science.staff": "Manage data science staff, instructors and TAs",
  "staff.manage": "Make someone staff, and give or take staff roles and permissions",
  "keys.staff": "Create, link and stop the router keys of staff, and of nobody in particular",
  "billing.view": "See the billing report: what Workers AI and the calls to Anthropic cost",
  "platform.view": "See what's failing, slow and used on the platform",
  "flags.manage": "Turn feature flags on and off, and set who gets them",
  "router.limits": "Set the limits for every router key",
  "router.voices": "Choose the voices that apps can speak with",
  "router.accounts": "Manage model backends",
} as const;
export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const isPermission = (value: string): value is Permission => Object.hasOwn(PERMISSIONS, value);

/** The Prisma `StaffRole` enum has the same ones. A test compares them. */
export const STAFF_ROLES = ["ADMIN", "WEB_DEV", "DATA_SCIENCE", "PROGRAM", "COHORT_MANAGER"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  ADMIN: "Admin",
  WEB_DEV: "Web dev staff",
  DATA_SCIENCE: "Data science staff",
  PROGRAM: "Program staff",
  COHORT_MANAGER: "Cohort manager",
};

/** What everyone on staff can do, whatever staff roles they have. */
const ALL_STAFF: readonly Permission[] = ["admin.open", "people.view", "profiles.all"];
const TRACK_STAFF: readonly Permission[] = ["help.view", "tokens.view", "audit.view"];

/** An Admin doesn't look after the fellows of a track. That takes the track's own role. */
export const STAFF_ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  ADMIN: ["staff.manage", "web_dev.staff", "data_science.staff", "people.others", "people.fellows", "cohorts.manage", "people.closed", "help.view", "tokens.view", "use.everyone", "audit.view", "audit.all", "keys.staff", "billing.view", "platform.view", "flags.manage", "router.limits", "router.voices", "router.accounts"],
  WEB_DEV: ["web_dev.fellows", "web_dev.keys", ...TRACK_STAFF],
  DATA_SCIENCE: ["data_science.fellows", "data_science.keys", ...TRACK_STAFF],
  PROGRAM: ["people.others"],
  COHORT_MANAGER: ["people.fellows", "cohorts.manage", "audit.view"],
};

/** These come only with the Admin role and can't be added to one person. */
export const ADMIN_ONLY: readonly Permission[] = ["staff.manage", "use.everyone", "audit.all", "router.limits", "router.voices", "router.accounts"];

/** The ones that can be added to one person, on top of their staff roles. */
export const EXTRA_PERMISSIONS: readonly Permission[] = ALL_PERMISSIONS.filter((permission) => !ADMIN_ONLY.includes(permission) && !ALL_STAFF.includes(permission));

export type StaffAccess = { staffRoles: readonly StaffRole[]; extraPermissions: readonly Permission[] };
export type Who = { roles: readonly Role[] } & StaffAccess;

/** The staff roles that together have every permission. The first staff get them, and whoever was staff before there were staff roles. */
export const EVERY_STAFF_ACCESS: { staffRoles: StaffRole[]; extraPermissions: Permission[] } = { staffRoles: ["ADMIN", "WEB_DEV", "DATA_SCIENCE"], extraPermissions: [] };

/** Reads both from an account's row in `staff_access`. Without a row it's none. A name that isn't in the lists anymore is left out. */
export const storedAccess = (stored: { staffRoles: readonly string[]; extraPermissions: readonly string[] } | null | undefined): { staffRoles: StaffRole[]; extraPermissions: Permission[] } => ({
  staffRoles: STAFF_ROLES.filter((role) => stored?.staffRoles.includes(role)),
  extraPermissions: EXTRA_PERMISSIONS.filter((permission) => stored?.extraPermissions.includes(permission)),
});
/** For a query, next to an account's roles: what storedAccess() reads (`staff_access`). */
export const STAFF_ACCESS = { select: { staffRoles: true, extraPermissions: true } } as const;

/** Everything someone may do. Without the Staff role that's nothing, whatever else is stored. */
export function permissionsOf(who: Who): ReadonlySet<Permission> {
  if (!who.roles.includes("STAFF")) return new Set();
  return new Set([...ALL_STAFF, ...who.staffRoles.flatMap((role) => STAFF_ROLE_PERMISSIONS[role]), ...who.extraPermissions.filter((permission) => EXTRA_PERMISSIONS.includes(permission))]);
}

/** For what everyone on staff can do: open the admin pages and see everyone's profile. Instructors and TAs aren't on staff by that role. */
export const isOnStaff = (who: { roles: readonly Role[] } | null | undefined): boolean => who?.roles.includes("STAFF") ?? false;

/** Null is a visitor who isn't signed in. */
export const can = (who: Who | null | undefined, permission: Permission): boolean => (who ? permissionsOf(who).has(permission) : false);

export const TRACKS = ["WEB_DEV", "DATA_SCIENCE"] as const;
export type TrackName = (typeof TRACKS)[number];
export const TRACK_LABELS: Record<TrackName, string> = { WEB_DEV: "Web dev", DATA_SCIENCE: "Data science" };
export const fellowsOf = (track: TrackName): Permission => (track === "WEB_DEV" ? "web_dev.fellows" : "data_science.fellows");
export const staffOf = (track: TrackName): Permission => (track === "WEB_DEV" ? "web_dev.staff" : "data_science.staff");

export const keysFor = (track: TrackName): Permission => (track === "WEB_DEV" ? "web_dev.keys" : "data_science.keys");

/** With `permission`, fellowsOf or keysFor. In every group one of the tracks has to be one's own. A fellow without a track is for the staff of either. */
const mayForFellow = (permission: (track: TrackName) => Permission) => (who: Who, groups: readonly (readonly TrackName[])[]) => {
  const known = groups.filter((group) => group.length > 0);
  return known.length > 0 ? known.every((group) => group.some((track) => can(who, permission(track)))) : TRACKS.some((track) => can(who, permission(track)));
};
/** May look after a fellow, from trackGroups() in lib/semesters.ts. */
export const canLookAfter = mayForFellow(fellowsOf);
/** The same for their router keys. */
export const canHandleKeysOf = mayForFellow(keysFor);

/** In addresses. */
export const TRACK_SLUGS: Record<TrackName, string> = { WEB_DEV: "web-dev", DATA_SCIENCE: "data-science" };
export const trackFromSlug = (slug: string): TrackName | null => TRACKS.find((track) => TRACK_SLUGS[track] === slug) ?? null;
