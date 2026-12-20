// Avatar object keys and URLs. A key is a random UUID plus the extension, so it
// cannot be guessed from a user id or a name. The key is the only handle on the
// object: the Worker finds the profile by Profile.avatarKey, checks visibility,
// then streams the object. Pure, unit tested.

import { AVATAR_TYPES, type AvatarType } from "./validate";

const KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;

export function newAvatarKey(type: AvatarType, uuid: string): string {
  return `${uuid}.${AVATAR_TYPES[type].extension}`;
}

/** True for a key this app could have produced. Anything else is 404 before any lookup. */
export function isAvatarKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}

/** Same-origin URL that serves the avatar (GET /api/avatars/[...key]). */
export function avatarUrl(key: string): string {
  return `/api/avatars/${key}`;
}

/** The image source for an avatar: the stored avatar, or the fallback (the GitHub picture in the header) or none. */
export function avatarSrc(profile: { avatarKey: string | null } | null, fallback: string | null = null): string | null {
  if (profile?.avatarKey && isAvatarKey(profile.avatarKey)) return avatarUrl(profile.avatarKey);
  return fallback;
}
