// Avatar upload, removal and reads. The object goes to the AvatarStore (R2 in
// the Worker) and the key goes to Profile.avatarKey. Visibility is checked
// before any object is read.

import type { Db } from "../auth/store";
import { canViewProfile, type Viewer } from "../profiles/visibility";
import { newAvatarKey, isAvatarKey } from "./keys";
import type { AvatarStore, StoredObject } from "./store";
import { validateAvatar, type AvatarCheck } from "./validate";

export type UploadResult = { ok: true; key: string } | { ok: false; status: 400 | 413 | 415; message: string };

/**
 * Stores a new avatar for the owner. The old object is deleted after the profile
 * points at the new one. If the database update fails, the new object is removed.
 */
export async function uploadAvatar(
  db: Db,
  store: AvatarStore,
  input: { userId: string; size: number; bytes: Uint8Array; uuid: string },
): Promise<UploadResult> {
  const check: AvatarCheck = validateAvatar({ size: input.size, bytes: input.bytes });
  if (!check.ok) {
    const status = check.code === "too_large" ? 413 : check.code === "unsupported_type" ? 415 : 400;
    return { ok: false, status, message: check.message };
  }

  const key = newAvatarKey(check.contentType, input.uuid);
  const profile = await db.profile.findUnique({ where: { userId: input.userId }, select: { avatarKey: true } });
  if (!profile) return { ok: false, status: 400, message: "Your profile is not ready yet. Reload the page and try again." };

  await store.put(key, input.bytes, check.contentType);
  try {
    await db.profile.update({ where: { userId: input.userId }, data: { avatarKey: key } });
  } catch (error) {
    await store.delete(key);
    throw error;
  }
  if (profile.avatarKey && profile.avatarKey !== key) {
    await deleteQuietly(store, profile.avatarKey);
  }
  return { ok: true, key };
}

/** Clears the owner's avatar and deletes the object. Idempotent. */
export async function removeAvatar(db: Db, store: AvatarStore, userId: string): Promise<void> {
  const profile = await db.profile.findUnique({ where: { userId }, select: { avatarKey: true } });
  if (!profile?.avatarKey) return;
  await db.profile.update({ where: { userId }, data: { avatarKey: null } });
  await deleteQuietly(store, profile.avatarKey);
}

/**
 * The avatar object for a key, if the viewer may see the profile it belongs to.
 * Returns null for an unknown key, a key the app would not produce, a hidden
 * profile, or a missing object. The route answers all four with 404.
 */
export async function readAvatar(db: Db, store: AvatarStore, key: string, viewer: Viewer): Promise<StoredObject | null> {
  if (!isAvatarKey(key)) return null;
  const profile = await db.profile.findFirst({
    where: { avatarKey: key },
    select: { userId: true, visibility: true, user: { select: { status: true } } },
  });
  if (!profile || !canViewProfile(viewer, profile)) return null;
  // Suspended owners' pictures are hidden like their profiles (staff may still see them).
  if (profile.user.status !== "ACTIVE" && viewer?.role !== "STAFF") return null;
  return store.get(key);
}

async function deleteQuietly(store: AvatarStore, key: string): Promise<void> {
  try {
    await store.delete(key);
  } catch {
    // The profile no longer points at it. A stray object is cleaned up by hand; the error is not logged with keys.
  }
}
