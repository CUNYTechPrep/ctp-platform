// Which of the classroom router's keys is the platform's own, as staff picked it (`platform_key`).
// Hints and the interviewer stop without it, so nobody can pause it, turn it off or give it to
// someone before staff picked another one. Server only.

import type { Db } from "../auth/store";

export const platformKeyOf = async (db: Pick<Db, "platformKey">) => (await db.platformKey.findUnique({ where: { id: "platform" }, select: { routerId: true } }))?.routerId ?? null;

/** For everything that would stop the key, or give it away. */
export const PLATFORM_KEY = { ok: false, status: 409, platform: true, message: "That's the platform's own key, and hints and the interviewer need it. Pick another one for the platform on the Model accounts page first." } as const;

/** With the same lock as linkKey, so a key never belongs to someone and to the platform. */
export async function pickPlatformKey(db: Db, routerId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
    if (await tx.routerKey.findUnique({ where: { routerId }, select: { id: true } })) throw new Error("the key went to someone");
    await tx.platformKey.upsert({ where: { id: "platform" }, update: { routerId }, create: { routerId } });
  });
}
