// Who may make whom an instructor or a TA. Pure: the pages show it and the server decides by it.

import { z } from "zod";

import { can, staffOf, TRACK_LABELS, TRACKS, type TrackName, type Who } from "../permissions";
import { ROLE_LABELS, type Role } from "../roles";
import { isTeachingRole, TEACHING_ROLES, type Teaching, type TeachingRole } from "../teaching";
import { NEEDS_SOMEONE_ELSE } from "./staff-access";

const tracks = z.array(z.enum(TRACKS)).max(TRACKS.length);
export const teachingSchema = z.object({ INSTRUCTOR: tracks, TA: tracks }).strict();

export type TeachingChange = { role: TeachingRole; track: TrackName; added: boolean };
/** Every role in a track that comes or goes. */
export const teachingChanges = (from: Teaching, to: Teaching): TeachingChange[] =>
  TEACHING_ROLES.flatMap((role) => TRACKS.filter((track) => from[role].includes(track) !== to[role].includes(track)).map((track) => ({ role, track, added: to[role].includes(track) })));

/** Why this change can't be made, or null. */
export function teachingProblem({ actor, from, to, isSelf }: { actor: Who; from: Teaching; to: Teaching; isSelf: boolean }): string | null {
  const changes = teachingChanges(from, to);
  if (isSelf && changes.some(({ added }) => added)) return NEEDS_SOMEONE_ELSE;
  // Anyone can step back.
  if (isSelf) return null;
  const other = changes.find(({ track }) => !can(actor, staffOf(track)));
  return other ? `Only the people who manage ${TRACK_LABELS[other.track].toLowerCase()} staff can do this.` : null;
}

/** The roles someone has with this. Without a track the role goes too, but nobody is left without any: then it stays, and opens nothing. */
export function withTeaching(roles: readonly Role[], teaching: Teaching): Role[] {
  const next = [...roles.filter((role) => !isTeachingRole(role)), ...TEACHING_ROLES.filter((role) => teaching[role].length > 0)];
  return next.length > 0 ? next : [...roles];
}

export const everyTeaching = ({ INSTRUCTOR, TA }: Teaching) => [...INSTRUCTOR.map((track) => ({ role: "INSTRUCTOR" as const, track })), ...TA.map((track) => ({ role: "TA" as const, track }))];
/** "Web dev instructor and data science TA". */
export function teachingInWords(teaching: Teaching): string {
  const words = everyTeaching(teaching).map(({ role, track }) => `${TRACK_LABELS[track].toLowerCase()} ${role === "TA" ? ROLE_LABELS.TA : ROLE_LABELS.INSTRUCTOR.toLowerCase()}`);
  const all = new Intl.ListFormat("en", { type: "conjunction" }).format(words);
  return all.charAt(0).toUpperCase() + all.slice(1);
}

/** As the audit log keeps it, like "TA.WEB_DEV". */
const names = (teaching: Teaching) => everyTeaching(teaching).map(({ role, track }) => `${role}.${track}`);
export const teachingAudit = ({ actorId, userId, from, to, source }: { actorId: string; userId: string; from: Teaching; to: Teaching; source?: "invitation" }) => ({ actorId, action: "user.teaching_changed", targetType: "user", targetId: userId, metadata: { from: names(from), to: names(to), ...(source ? { source } : {}) } });
