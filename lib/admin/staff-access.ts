// Who may change whose staff roles and permissions. Pure: the pages show it and the server decides by it.

import { can, EXTRA_PERMISSIONS, fellowsOf, keysFor, PERMISSIONS, STAFF_ROLE_LABELS, STAFF_ROLES, staffOf, TRACK_LABELS, TRACKS, type Permission, type StaffAccess, type StaffRole, type TrackName, type Who } from "../permissions";

type Item = StaffRole | Permission;
const itemsOf = ({ staffRoles, extraPermissions }: StaffAccess): Item[] => [...staffRoles, ...extraPermissions];

export const sameAccess = (a: StaffAccess, b: StaffAccess) => itemsOf(a).sort().join() === itemsOf(b).sort().join();

/** In a fixed order and without doubles, as it's stored. */
export const tidyAccess = ({ staffRoles, extraPermissions }: StaffAccess): { staffRoles: StaffRole[]; extraPermissions: Permission[] } => ({
  staffRoles: STAFF_ROLES.filter((role) => staffRoles.includes(role)),
  extraPermissions: EXTRA_PERMISSIONS.filter((permission) => extraPermissions.includes(permission)),
});

/** "Admin and Web dev staff, with 1 more permission". */
export function accessInWords({ staffRoles, extraPermissions }: StaffAccess): string {
  const roles = new Intl.ListFormat("en", { type: "conjunction" }).format(staffRoles.map((role) => STAFF_ROLE_LABELS[role]));
  const more = extraPermissions.length > 0 ? `${extraPermissions.length} ${roles ? "more " : ""}${extraPermissions.length === 1 ? "permission" : "permissions"}` : "";
  return roles && more ? `${roles}, with ${more}` : roles || more || "No staff roles yet";
}

/** What a change gives and takes, each as its box on the page says it. */
export function accessChange(from: StaffAccess, to: StaffAccess): { gives: string[]; takes: string[] } {
  const missing = (a: StaffAccess, b: StaffAccess) => [...b.staffRoles.filter((role) => !a.staffRoles.includes(role)).map((role) => STAFF_ROLE_LABELS[role]), ...b.extraPermissions.filter((permission) => !a.extraPermissions.includes(permission)).map((permission) => PERMISSIONS[permission])];
  return { gives: missing(from, to), takes: missing(to, from) };
}

/** What the staff of a track can give and take there. Not managing itself: only an Admin passes that on. */
const ofTrack = (track: TrackName): Item[] => [track, fellowsOf(track), keysFor(track)];

export const NEEDS_SOMEONE_ELSE = "You can't give yourself more. Ask someone else.";
export const LAST_ADMIN = "There has to be an Admin. Make someone else one first.";

/** Why this change can't be made, or null. */
export function accessProblem({ actor, from, to, isSelf, otherAdmins }: { actor: Who; from: StaffAccess; to: StaffAccess; isSelf: boolean; /** Admins besides this person whose account is open. */ otherAdmins: number }): string | null {
  const [before, after] = [itemsOf(from), itemsOf(to)];
  const added = after.filter((item) => !before.includes(item));
  const removed = before.filter((item) => !after.includes(item));
  if (to.extraPermissions.some((permission) => !EXTRA_PERMISSIONS.includes(permission))) return "Only an Admin can have that, so it can't be added on its own.";
  if (isSelf && added.length > 0) return NEEDS_SOMEONE_ELSE;
  if (removed.includes("ADMIN") && otherAdmins === 0) return LAST_ADMIN;
  // Anyone can step back.
  if (isSelf || can(actor, "staff.manage")) return null;
  const mine = TRACKS.filter((track) => can(actor, staffOf(track)));
  if (mine.length === 0) return "Only an Admin can change staff roles.";
  const allowed = mine.flatMap(ofTrack);
  if ([...added, ...removed].every((item) => allowed.includes(item))) return null;
  return `You can only add and remove ${mine.map((track) => TRACK_LABELS[track].toLowerCase()).join(" and ")} staff.`;
}

/** What someone has after they join or leave a track. Managing its staff is left as it is. */
export const withTrack = ({ staffRoles, extraPermissions }: StaffAccess, track: TrackName) => tidyAccess({ staffRoles: [...staffRoles, track], extraPermissions });
export const withoutTrack = ({ staffRoles, extraPermissions }: StaffAccess, track: TrackName) => tidyAccess({ staffRoles: staffRoles.filter((role) => role !== track), extraPermissions: extraPermissions.filter((permission) => permission !== fellowsOf(track) && permission !== keysFor(track)) });
