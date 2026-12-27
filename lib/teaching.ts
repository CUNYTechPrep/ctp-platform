// Who teaches or is a TA. Both are account roles, and on their own they open nothing: it also takes a track, which
// the staff of that track give (lib/admin/teaching.ts), and a place in one of its sections. Pure.

import type { SectionRole } from "../generated/prisma/enums";
import { TRACKS, type TrackName } from "./permissions";
import type { Role } from "./roles";

export const TEACHING_ROLES = ["INSTRUCTOR", "TA"] as const satisfies readonly (Role & SectionRole)[];
export type TeachingRole = (typeof TEACHING_ROLES)[number];
export const isTeachingRole = (role: Role): role is TeachingRole => (TEACHING_ROLES as readonly Role[]).includes(role);

/** The tracks someone has each role in. */
export type Teaching = Record<TeachingRole, TrackName[]>;
export const NO_TEACHING: Teaching = { INSTRUCTOR: [], TA: [] };

/** For a query, next to an account's roles: what storedTeaching() reads (`teaching_tracks`). */
export const TEACHING = { select: { instructor: true, ta: true } } as const;

/** In a fixed order and without doubles. */
export const tidyTeaching = (teaching: Teaching): Teaching => ({ INSTRUCTOR: TRACKS.filter((track) => teaching.INSTRUCTOR.includes(track)), TA: TRACKS.filter((track) => teaching.TA.includes(track)) });
export const sameTeaching = (a: Teaching, b: Teaching) => JSON.stringify(tidyTeaching(a)) === JSON.stringify(tidyTeaching(b));

/** What counts now: a list counts only with its role. */
export const storedTeaching = (roles: readonly Role[], stored: { instructor: readonly TrackName[]; ta: readonly TrackName[] } | null | undefined): Teaching =>
  tidyTeaching({ INSTRUCTOR: roles.includes("INSTRUCTOR") ? [...(stored?.instructor ?? [])] : [], TA: roles.includes("TA") ? [...(stored?.ta ?? [])] : [] });

type Row = { role: SectionRole; semesterId: string; track: TrackName };
/**
 * The places that count, of someone's places in sections. A place as an instructor or a TA takes the role in the section's
 * track. Nobody has one next to a place as a fellow in the same semester and track, because that would show them the
 * work and the solutions of the others in it.
 */
export const placesThatCount = <T>(rows: readonly T[], teaching: Teaching, about: (row: T) => Row): T[] => {
  const all = rows.map(about);
  return rows.filter((_, index) => {
    const { role, semesterId, track } = all[index]!;
    if (role === "FELLOW") return true;
    return teaching[role].includes(track) && !all.some((other) => other.role === "FELLOW" && other.semesterId === semesterId && other.track === track);
  });
};
