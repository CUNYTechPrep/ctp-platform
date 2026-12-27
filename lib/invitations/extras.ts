// The part of an invitation that goes with its role (grant.ts). Pure, for the forms and the server.

import { z } from "zod";

import { tidyAccess, sameAccess } from "../admin/staff-access";
import { EXTRA_PERMISSIONS, STAFF_ROLES, TRACKS, type Permission, type StaffAccess, type StaffRole, type TrackName } from "../permissions";
import { sameTeaching, tidyTeaching, type Teaching } from "../teaching";

export type GrantExtras = { staffRoles: StaffRole[]; extraPermissions: Permission[]; instructorTracks: TrackName[]; taTracks: TrackName[] };
export const NO_EXTRAS: GrantExtras = { staffRoles: [], extraPermissions: [], instructorTracks: [], taTracks: [] };

const tracks = z.array(z.enum(TRACKS)).max(TRACKS.length);
export const extrasFields = {
  staffRoles: z.array(z.enum(STAFF_ROLES)).max(STAFF_ROLES.length),
  extraPermissions: z.array(z.enum(EXTRA_PERMISSIONS as [Permission, ...Permission[]])).max(EXTRA_PERMISSIONS.length),
  instructorTracks: tracks,
  taTracks: tracks,
};
export const extrasSchema = z.object(extrasFields).strict();

type Stored = { staffRoles: readonly string[]; extraPermissions: readonly string[]; instructorTracks: readonly TrackName[]; taTracks: readonly TrackName[] };
export const accessOf = ({ staffRoles, extraPermissions }: GrantExtras): StaffAccess => ({ staffRoles, extraPermissions });
export const teachingOf = ({ instructorTracks, taTracks }: Pick<GrantExtras, "instructorTracks" | "taTracks">): Teaching => ({ INSTRUCTOR: instructorTracks, TA: taTracks });
/** In a fixed order and without doubles, as it's stored. */
export function extrasOf(extras: GrantExtras): GrantExtras {
  const teaching = tidyTeaching(teachingOf(extras));
  return { ...tidyAccess(extras), instructorTracks: teaching.INSTRUCTOR, taTracks: teaching.TA };
}
/** A name that isn't in the lists anymore is left out. */
export const storedExtras = ({ staffRoles, extraPermissions, instructorTracks, taTracks }: Stored): GrantExtras =>
  extrasOf({ staffRoles: STAFF_ROLES.filter((role) => staffRoles.includes(role)), extraPermissions: EXTRA_PERMISSIONS.filter((permission) => extraPermissions.includes(permission)), instructorTracks: [...instructorTracks], taTracks: [...taTracks] });
export const sameExtras = (a: GrantExtras, b: GrantExtras) => sameAccess(a, b) && sameTeaching(teachingOf(a), teachingOf(b));
export const isEmpty = (extras: GrantExtras) => sameExtras(extras, NO_EXTRAS);

/** One list, as in the entries about someone's staff roles and tracks. */
export const grantInAudit = ({ staffRoles, extraPermissions, instructorTracks, taTracks }: GrantExtras): string[] => [...staffRoles, ...extraPermissions, ...instructorTracks.map((track) => `INSTRUCTOR.${track}`), ...taTracks.map((track) => `TA.${track}`)];
