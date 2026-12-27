// Avatar upload, removal and reads. The object goes to the AvatarStore (R2 in
// the Worker) and the key goes to Profile.avatarKey. Visibility is checked
// before any object is read.

import type { Db } from "../auth/store";
import { isHiddenByDrop } from "../cohorts/dropped";
import { canViewProfile, type Viewer } from "../profiles/visibility";
import { newAvatarKey, isAvatarKey } from "./keys";
import type { AvatarStore, StoredObject } from "./store";
import { stripPicture } from "./strip";
import { validateAvatar, type AvatarCheck } from "./validate";
import { isOnStaff } from "../permissions";

export type UploadResult = { ok: true; key: string } | { ok: false; status: 400 | 409 | 413 | 415; message: string };

// Attempts for a removal that keeps losing the compare-and-swap to a concurrent upload.
const REMOVE_ATTEMPTS = 3;

/**
 * Stores a new avatar for the owner, without the place and the other notes that
 * are in the file, and makes it the profile's picture. The swap is a compare-and-swap on the key that was read: if another request changed the
 * avatar in the meantime, this upload loses, its object is deleted and the caller
 * gets a 409 to retry. Only the key this request displaced is deleted afterwards.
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

  const picture = stripPicture(input.bytes, check.contentType);
  if (!picture) return { ok: false, status: 415, message: "That image can't be read. Save it again as a PNG or JPEG, then choose the new file." };

  const key = newAvatarKey(check.contentType, input.uuid);
  const profile = await db.profile.findUnique({ where: { userId: input.userId }, select: { avatarKey: true } });
  if (!profile) return { ok: false, status: 400, message: "Your profile is not ready yet. Reload the page and try again." };

  await store.put(key, picture, check.contentType);
  let swapped: { count: number };
  try {
    swapped = await db.profile.updateMany({
      where: { userId: input.userId, avatarKey: profile.avatarKey },
      data: { avatarKey: key },
    });
  } catch (error) {
    await store.delete(key);
    throw error;
  }
  if (swapped.count !== 1) {
    await deleteQuietly(store, key);
    return { ok: false, status: 409, message: "Your picture changed while this one was uploading. Try again." };
  }
  if (profile.avatarKey && profile.avatarKey !== key) {
    await deleteQuietly(store, profile.avatarKey);
  }
  return { ok: true, key };
}

/**
 * Clears the owner's avatar and deletes the object. Idempotent. The clear is a
 * compare-and-swap on the key read: if an upload won in between, the key is read
 * again and that newer picture is the one removed.
 */
export async function removeAvatar(db: Db, store: AvatarStore, userId: string): Promise<void> {
  for (let attempt = 0; attempt < REMOVE_ATTEMPTS; attempt += 1) {
    const profile = await db.profile.findUnique({ where: { userId }, select: { avatarKey: true } });
    if (!profile?.avatarKey) return;
    const cleared = await db.profile.updateMany({
      where: { userId, avatarKey: profile.avatarKey },
      data: { avatarKey: null },
    });
    if (cleared.count === 1) {
      await deleteQuietly(store, profile.avatarKey);
      return;
    }
  }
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
  if (!profile || !canViewProfile(viewer, { ...profile, dropped: await isHiddenByDrop(db, profile.userId) })) return null;
  // Suspended owners' pictures are hidden like their profiles (staff may still see them).
  if (profile.user.status !== "ACTIVE" && !isOnStaff(viewer)) return null;
  return store.get(key);
}

async function deleteQuietly(store: AvatarStore, key: string): Promise<void> {
  try {
    await store.delete(key);
  } catch {
    // The profile no longer points at it. A stray object is cleaned up by hand; the error is not logged with keys.
  }
}
