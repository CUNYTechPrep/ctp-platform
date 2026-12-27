// People in a list for someone else: a name, and the picture and the profile only when whoever looks may open it. Server only.

import { avatarSrc } from "../avatars/keys";
import type { Db } from "../auth/store";
import { visibleProfilesWhere, type Viewer } from "./visibility";

/** All that a browser gets of someone in such a list. */
export type PersonToShow = { name: string; /** Its address. Null when they can't open it, and then there's no picture either. */ profile: string | null; image: string | null };

/** The profiles this viewer may open, of these people, by user id. One query, with the rule that the profile page has. */
export async function profilesToShow(db: Db, viewer: Viewer, userIds: string[], now: Date): Promise<Map<string, Omit<PersonToShow, "name">>> {
  if (userIds.length === 0) return new Map();
  const rows = await db.profile.findMany({ where: { AND: [{ userId: { in: [...new Set(userIds)] } }, visibleProfilesWhere(viewer, now)] }, select: { userId: true, publicId: true, avatarKey: true } });
  return new Map(rows.map(({ userId, publicId, avatarKey }) => [userId, { profile: `/people/${publicId}`, image: avatarSrc({ avatarKey }) }]));
}
