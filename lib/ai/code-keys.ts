// Which of the router's keys is whose. The route checks that it's staff who asks.

import { z } from "zod";

import type { Db } from "../auth/store";
import { hasRole, rolesOf } from "../roles";

export const codeKeySchema = z.object({ keyId: z.string().regex(/^(?!sk-)[\w-]{1,32}$/, "That has to be the id of a key, not the key."), userId: z.string().min(1).max(64).nullable() });

export type CodeKeyHolder = { id: string; name: string; login: string | null; keyId: string | null };
export type SetResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

/** `userId` has to be the one who's signed in. */
export async function keyOf(db: Db, userId: string): Promise<string | null> {
  return (await db.codeKey.findUnique({ where: { userId }, select: { id: true } }))?.id ?? null;
}

/** Every fellow, and whoever still has a key from when they were one. */
export async function listCodeKeyHolders(db: Db): Promise<CodeKeyHolder[]> {
  const rows = await db.user.findMany({
    where: { OR: [{ ...hasRole("FELLOW"), status: "ACTIVE" }, { codeKey: { isNot: null } }] },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, githubLogin: true, codeKey: { select: { id: true } } },
  });
  return rows.map(({ id, name, githubLogin, codeKey }) => ({ id, name, login: githubLogin, keyId: codeKey?.id ?? null }));
}

/** Gives a key to a fellow, moves it to another one, or with no `userId` takes it off whoever has it. */
export async function setCodeKey(db: Db, { actorId, keyId, userId }: { actorId: string; keyId: string; userId: string | null }): Promise<SetResult> {
  return db.$transaction(async (tx): Promise<SetResult> => {
    // Two people can press the button at once. The second waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('code_keys'))::text`;
    const [user, before] = await Promise.all([
      userId ? tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, status: true, codeKey: { select: { id: true } } } }) : null,
      tx.codeKey.findUnique({ where: { id: keyId }, select: { userId: true } }),
    ]);
    if ((before?.userId ?? null) === userId) return { ok: true };
    if (userId) {
      if (!user) return { ok: false, status: 404, message: "There's no such account." };
      if (!rolesOf(user).includes("FELLOW") || user.status !== "ACTIVE") return { ok: false, status: 409, message: "Only fellows can have a Claude Code key here." };
      if (user.codeKey) return { ok: false, status: 409, message: "They have another key already. Take that one off first." };
    }
    if (before) await tx.codeKey.delete({ where: { id: keyId } });
    if (userId) await tx.codeKey.create({ data: { id: keyId, userId } });
    await tx.auditLog.createMany({
      data: [
        ...(before ? [{ actorId, action: "code_key.taken_off", targetType: "user", targetId: before.userId, metadata: { keyId } }] : []),
        ...(userId ? [{ actorId, action: "code_key.given", targetType: "user", targetId: userId, metadata: { keyId } }] : []),
      ],
    });
    return { ok: true };
  });
}
