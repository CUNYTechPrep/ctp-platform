// Whose account, invitation or key someone on staff may change. lib/permissions.ts says what they
// may do, and this says to whom: a fellow belongs to the staff of their track.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { can, canLookAfter, type Permission, type TrackName, type Who } from "../permissions";
import { ROLES, rolesOf, type Role } from "../roles";

type Reads = Db | Prisma.TransactionClient;

export const OTHER_TRACK = "Only the staff of this fellow's track can do this.";
export const NOT_THEIRS = "Your staff roles don't cover this.";

const FOR_ROLE = (role: Role): Permission => (role === "STAFF" ? "staff.manage" : role === "FELLOW" ? "people.fellows" : "people.others");

/** Any of these opens the pages and routes for inviting people and changing accounts. What for is checked for each one. */
export const PEOPLE_PERMISSIONS = ["people.others", "people.fellows", "staff.manage"] as const satisfies readonly Permission[];
/** The same for router keys. */
export const KEY_PERMISSIONS = ["web_dev.fellows", "data_science.fellows", "keys.staff"] as const satisfies readonly Permission[];
export const TRACK_FELLOWS = ["web_dev.fellows", "data_science.fellows"] as const satisfies readonly Permission[];

/** May look at who works with a track. */
export const TRACK_PEOPLE = [...TRACK_FELLOWS, "web_dev.staff", "data_science.staff"] as const satisfies readonly Permission[];

export const canAny = (who: Who, permissions: readonly Permission[]) => permissions.some((permission) => can(who, permission));

/** May give or take this role, or invite someone with it. */
export const mayGiveRole = (who: Who, role: Role) => can(who, FOR_ROLE(role));
export const rolesToGive = (who: Who) => ROLES.filter((role) => mayGiveRole(who, role));
/** Only the roles that change count. */
export const mayChangeRoles = (who: Who, from: readonly Role[], to: readonly Role[]) => [...from, ...to].filter((role) => from.includes(role) !== to.includes(role)).every((role) => mayGiveRole(who, role));
/** May close an account with these roles. */
export const mayRemove = (who: Who, roles: readonly Role[]) => roles.every((role) => mayGiveRole(who, role));

/** Where someone is or was a fellow, the newest cohort first. */
export const FELLOW_PLACES = { where: { role: "FELLOW" }, orderBy: [{ cohort: { year: "desc" } }, { cohort: { season: "desc" } }], select: { track: true } } satisfies Prisma.User$cohortMembershipsArgs;
const OF_PERSON = { role: true, extraRoles: true, cohortMemberships: FELLOW_PLACES } satisfies Prisma.UserSelect;

/** A fellow's track in the newest cohort they're in. Empty without one. */
export const tracksIn = (memberships: readonly { track: TrackName | null }[]): TrackName[] => (memberships[0]?.track ? [memberships[0].track] : []);

/** Why this person may not change the badges of that fellow, or null. An account that isn't there is for the caller to answer. */
export async function badgeRefusal(db: Reads, who: Who, userId: string): Promise<string | null> {
  const person = await db.user.findUnique({ where: { id: userId }, select: OF_PERSON });
  return !person || canLookAfter(who, tracksIn(person.cohortMemberships)) ? null : OTHER_TRACK;
}

/** Why someone may not handle the keys of a person with these roles, or null. */
export function mayHandleKeys(who: Who, roles: readonly Role[], fellowPlaces: readonly { track: TrackName | null }[]): string | null {
  const fellow = roles.includes("FELLOW");
  if (fellow && !canLookAfter(who, tracksIn(fellowPlaces))) return OTHER_TRACK;
  // Staff, and TAs and instructors who aren't fellows.
  return (roles.includes("STAFF") || !fellow) && !can(who, "keys.staff") ? NOT_THEIRS : null;
}

/** Why this person may not make, stop or change a key of that account, or null. A key of nobody (null) is for whoever has keys.staff. */
export async function keyRefusal(db: Reads, who: Who, userId: string | null): Promise<string | null> {
  const person = userId === null ? null : await db.user.findUnique({ where: { id: userId }, select: OF_PERSON });
  if (!person) return can(who, "keys.staff") ? null : NOT_THEIRS;
  return mayHandleKeys(who, rolesOf(person), person.cohortMemberships);
}

/** The same, for a key by the router's id. */
export async function routerKeyRefusal(db: Reads, who: Who, routerId: string): Promise<string | null> {
  const key = await db.routerKey.findUnique({ where: { routerId }, select: { userId: true } });
  return keyRefusal(db, who, key?.userId ?? null);
}
