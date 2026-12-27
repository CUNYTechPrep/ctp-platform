// Avatar upload, replacement, removal and visibility against the local Postgres,
// with the in-memory object store. Fixtures are namespaced and removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { Role } from "../../generated/prisma-node/enums";
import { createAdapter } from "../db";
import type { Db } from "../auth/store";
import { ensureProfile } from "../profiles/service";
import { JPEG, jpegWithNotes, PLACE, PNG } from "./sample-pictures";
import { readAvatar, removeAvatar, uploadAvatar } from "./service";
import { memoryAvatarStore } from "./store";
import { isAvatarKey } from "./keys";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the avatar integration tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "ctp-test.example";
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const store = memoryAvatarStore();

const TEXT = new TextEncoder().encode("not an image at all, just text");

async function makeUser(label: string, role: Role) {
  const user = await db.user.create({ data: { name: `Avatar ${label} ${RUN}`, email: `${label}-${RUN}@${DOMAIN}`, role, emailVerified: true } });
  const profile = await ensureProfile(db, { id: user.id });
  return { user, profile };
}

afterAll(async () => {
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await db.profile.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("uploadAvatar", () => {
  it("stores the object under a non-guessable key and points the profile at it", async () => {
    const { user } = await makeUser("up-png", Role.FELLOW);
    const result = await uploadAvatar(db, store, { userId: user.id, size: PNG.byteLength, bytes: PNG, uuid: randomUUID() });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.key.endsWith(".png")).toBe(true);
    expect(isAvatarKey(result.key)).toBe(true);
    expect((await db.profile.findUniqueOrThrow({ where: { userId: user.id } })).avatarKey).toBe(result.key);
    expect(store.keys()).toContain(result.key);
  });

  it("replaces the old object when a new avatar is uploaded", async () => {
    const { user } = await makeUser("replace", Role.FELLOW);
    const first = await uploadAvatar(db, store, { userId: user.id, size: PNG.byteLength, bytes: PNG, uuid: randomUUID() });
    const second = await uploadAvatar(db, store, { userId: user.id, size: JPEG.byteLength, bytes: JPEG, uuid: randomUUID() });
    if (!first.ok || !second.ok) throw new Error("upload failed");
    expect(second.key.endsWith(".jpg")).toBe(true);
    expect(store.keys()).not.toContain(first.key);
    expect(store.keys()).toContain(second.key);
  });

  it("stores the picture without the place it was taken", async () => {
    const { user } = await makeUser("place", Role.FELLOW);
    const photo = jpegWithNotes(6);
    const result = await uploadAvatar(db, store, { userId: user.id, size: photo.byteLength, bytes: photo, uuid: randomUUID() });
    if (!result.ok) throw new Error("upload failed");
    const stored = await new Response((await store.get(result.key))!.body as BodyInit).text();
    expect(stored).toContain("JFIF");
    expect(stored).not.toContain(PLACE);
  });

  it("refuses a picture that stops halfway, and writes nothing", async () => {
    const { user } = await makeUser("half", Role.FELLOW);
    const before = store.keys().length;
    const half = JPEG.slice(0, 24);
    expect(await uploadAvatar(db, store, { userId: user.id, size: half.byteLength, bytes: half, uuid: randomUUID() })).toMatchObject({ ok: false, status: 415 });
    expect(store.keys().length).toBe(before);
  });

  it("refuses a text file named .png and writes nothing", async () => {
    const { user } = await makeUser("fake", Role.FELLOW);
    const before = store.keys().length;
    const result = await uploadAvatar(db, store, { userId: user.id, size: TEXT.byteLength, bytes: TEXT, uuid: randomUUID() });
    expect(result).toMatchObject({ ok: false, status: 415 });
    expect(store.keys().length).toBe(before);
    expect((await db.profile.findUniqueOrThrow({ where: { userId: user.id } })).avatarKey).toBeNull();
  });

  it("refuses an oversized file with 413", async () => {
    const { user } = await makeUser("big", Role.FELLOW);
    const result = await uploadAvatar(db, store, { userId: user.id, size: 3 * 1024 * 1024, bytes: PNG, uuid: randomUUID() });
    expect(result).toMatchObject({ ok: false, status: 413 });
  });
});

describe("removeAvatar and readAvatar", () => {
  it("removes the object and clears the key; a second removal is a no-op", async () => {
    const { user } = await makeUser("remove", Role.FELLOW);
    const up = await uploadAvatar(db, store, { userId: user.id, size: PNG.byteLength, bytes: PNG, uuid: randomUUID() });
    if (!up.ok) throw new Error("upload failed");
    await removeAvatar(db, store, user.id);
    expect(store.keys()).not.toContain(up.key);
    expect((await db.profile.findUniqueOrThrow({ where: { userId: user.id } })).avatarKey).toBeNull();
    await expect(removeAvatar(db, store, user.id)).resolves.toBeUndefined();
  });

  it("serves an avatar only when the profile's visibility allows the viewer", async () => {
    const owner = await makeUser("vis-owner", Role.FELLOW);
    const up = await uploadAvatar(db, store, { userId: owner.user.id, size: PNG.byteLength, bytes: PNG, uuid: randomUUID() });
    if (!up.ok) throw new Error("upload failed");
    await db.profile.update({ where: { userId: owner.user.id }, data: { visibility: "PLATFORM" } });

    const fellow = { userId: "viewer-fellow", roles: ["FELLOW" as const], dropped: false };
    const roleless = { userId: "viewer-without-role", roles: [], dropped: false };
    expect(await readAvatar(db, store, up.key, null)).toBeNull();
    expect(await readAvatar(db, store, up.key, roleless)).toBeNull();
    expect(await readAvatar(db, store, up.key, fellow)).not.toBeNull();
    expect(await readAvatar(db, store, up.key, { userId: owner.user.id, roles: ["FELLOW"], dropped: false })).not.toBeNull();

    await db.profile.update({ where: { userId: owner.user.id }, data: { visibility: "PRIVATE" } });
    expect(await readAvatar(db, store, up.key, fellow)).toBeNull();
    expect(await readAvatar(db, store, up.key, { userId: "staff-viewer", roles: ["STAFF"], dropped: false })).not.toBeNull();
  });

  it("does not let a stale upload overwrite a newer avatar: it loses the swap, cleans up its own object and gets 409", async () => {
    const { user } = await makeUser("cas-up", Role.FELLOW);
    const current = await uploadAvatar(db, store, { userId: user.id, size: PNG.byteLength, bytes: PNG, uuid: randomUUID() });
    if (!current.ok) throw new Error("upload failed");
    // The racing request read the profile before `current` was stored, so it sees no avatar.
    const before = store.keys();
    const staleDb = staleFirstRead(db, null);
    const result = await uploadAvatar(staleDb, store, { userId: user.id, size: JPEG.byteLength, bytes: JPEG, uuid: randomUUID() });
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(store.keys()).toContain(current.key);
    expect(store.keys().filter((key) => !before.includes(key))).toEqual([]);
    expect((await db.profile.findUniqueOrThrow({ where: { userId: user.id } })).avatarKey).toBe(current.key);
  });
});

describe("removeAvatar under a concurrent upload", () => {
  it("removes the newer avatar when the first read was stale, and deletes that object", async () => {
    const { user } = await makeUser("cas-remove", Role.FELLOW);
    const current = await uploadAvatar(db, store, { userId: user.id, size: PNG.byteLength, bytes: PNG, uuid: randomUUID() });
    if (!current.ok) throw new Error("upload failed");
    await removeAvatar(staleFirstRead(db, "stale-key-not-in-store"), store, user.id);
    expect(store.keys()).not.toContain(current.key);
    expect((await db.profile.findUniqueOrThrow({ where: { userId: user.id } })).avatarKey).toBeNull();
  });
});

/** A database view whose first profile read returns a stale avatar key; later reads and writes are real. */
function staleFirstRead(real: Db, staleKey: string | null): Db {
  let first = true;
  return {
    profile: {
      findUnique: (args: Parameters<typeof real.profile.findUnique>[0]) => {
        if (first) {
          first = false;
          return Promise.resolve({ avatarKey: staleKey });
        }
        return real.profile.findUnique(args);
      },
      updateMany: (args: Parameters<typeof real.profile.updateMany>[0]) => real.profile.updateMany(args),
    },
  } as unknown as Db;
}

describe("readAvatar null cases", () => {
  it("returns null for a key the app would not produce, without touching the database", async () => {
    expect(await readAvatar(db, store, "../etc/passwd", null)).toBeNull();
  });
});
