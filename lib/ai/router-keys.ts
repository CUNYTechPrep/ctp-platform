// Which of the classroom router's keys is whose. The route checks that it's staff who asks.

import { z } from "zod";

import type { Db } from "../auth/store";
import { hasRole, rolesOf, type Role } from "../roles";

/** CODE is for Claude Code and nothing else. MODELS is for the router's other models. */
export const KEY_KINDS = ["CODE", "MODELS"] as const;
export type KeyKind = (typeof KEY_KINDS)[number];

/** The router's id for a key. Never the key, which starts with sk-. */
export const routerIdSchema = z.string().regex(/^(?!sk-)[\w-]{1,32}$/, "That has to be the id of a key, not the key.");
export const linkKeySchema = z.object({ routerId: routerIdSchema, kind: z.enum(KEY_KINDS), userId: z.string().min(1).max(64).nullable() });

export type KeyHolder = { id: string; name: string; login: string | null; /** The router's ids. */ keys: string[]; /** Can get another key. */ active: boolean };
type Refusal = { ok: false; status: 404 | 409; message: string };
export type LinkResult = { ok: true } | Refusal;

/** The router's ids of someone's Claude Code keys. The page checks who's asking. */
export async function codeKeysOf(db: Db, userId: string): Promise<string[]> {
  return (await db.routerKey.findMany({ where: { userId, kind: "CODE" }, orderBy: { createdAt: "asc" }, select: { routerId: true } })).map(({ routerId }) => routerId);
}

/** Every fellow, and whoever still has a key from when they were one. */
export async function listKeyHolders(db: Db): Promise<KeyHolder[]> {
  const rows = await db.user.findMany({
    where: { OR: [{ ...hasRole("FELLOW"), status: "ACTIVE" }, { routerKeys: { some: {} } }] },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, githubLogin: true, role: true, extraRoles: true, status: true, routerKeys: { select: { routerId: true } } },
  });
  return rows.map(({ id, name, githubLogin, routerKeys, ...user }) => ({ id, name, login: githubLogin, keys: routerKeys.map(({ routerId }) => routerId), active: refusalFor(user) === null }));
}

/** Why this account can't get a key, or null when it can. */
export function refusalFor(user: { role: Role; extraRoles: Role[]; status: string } | null): Refusal | null {
  if (!user) return { ok: false, status: 404, message: "There's no such account." };
  if (!rolesOf(user).includes("FELLOW") || user.status !== "ACTIVE") return { ok: false, status: 409, message: "Only fellows can have a key here." };
  return null;
}

/** Gives a key to a fellow, moves it to another one, or with no `userId` takes it off whoever has it. */
export async function linkKey(db: Db, { actorId, routerId, kind, userId }: { actorId: string; routerId: string; kind: KeyKind; userId: string | null }): Promise<LinkResult> {
  return db.$transaction(async (tx): Promise<LinkResult> => {
    // Two people can press the button at once. The second waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
    const [user, before] = await Promise.all([
      userId ? tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, status: true } }) : null,
      tx.routerKey.findUnique({ where: { routerId }, select: { id: true, userId: true } }),
    ]);
    if ((before?.userId ?? null) === userId) return { ok: true };
    if (userId) {
      const refusal = refusalFor(user);
      if (refusal) return refusal;
    }
    // The same key keeps its id when it moves to someone else.
    let id = before?.id ?? "";
    if (before && userId) await tx.routerKey.update({ where: { id }, data: { userId } });
    else if (before) await tx.routerKey.delete({ where: { id } });
    else if (userId) id = (await tx.routerKey.create({ data: { routerId, kind, userId }, select: { id: true } })).id;
    const metadata = { keyId: id, routerId };
    await tx.auditLog.createMany({
      data: [
        ...(before ? [{ actorId, action: "router_key.taken_off", targetType: "user", targetId: before.userId, metadata }] : []),
        ...(userId ? [{ actorId, action: "router_key.given", targetType: "user", targetId: userId, metadata }] : []),
      ],
    });
    return { ok: true };
  });
}
