// What someone may do on the platform beyond what every member can. Every staff check asks
// for one of these, and never for a role's name. A role is only a set of them, so who may do
// what is decided here and nowhere else (docs/permissions.md).
//
// Homework has its own rules, by section: lib/homework/access.ts.

import type { Role } from "./roles";

export const PERMISSIONS = {
  "admin.open": "Open the admin pages",
  "people.view": "See everyone with an account",
  "people.invite": "Invite people, and revoke invitations",
  "people.roles": "Change people's roles",
  "people.remove": "Remove an account",
  "people.closed": "Read what's kept of a removed account",
  "profiles.all": "See every profile, also private ones",
  "badges.give": "Give and take away badges",
  "help.view": "See what AI help a fellow used",
  "tokens.view": "See what the platform and every key used",
  "keys.manage": "Create, link and stop router keys, and set the limits of one",
  "router.limits": "Set the limits for every router key",
  "router.accounts": "Look after the accounts that pay for the models",
  "audit.view": "Read the audit log",
} as const;
export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

const OF_ROLE: Partial<Record<Role, readonly Permission[]>> = { STAFF: ALL_PERMISSIONS };

/** Null is a visitor who isn't signed in. */
export const can = (who: { roles: readonly Role[] } | null | undefined, permission: Permission): boolean => who?.roles.some((role) => OF_ROLE[role]?.includes(permission)) ?? false;
