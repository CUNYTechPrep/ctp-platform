// From when to when each key used an account of its own (`backend_keys`). The router says which
// one a key uses now, and only this has the dates. Server only.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { hasRole, rolesOf } from "../roles";

/** Ends what's over and starts what's new. A new row for another account, and for another owner of the same key. */
export async function recordBackendIn(tx: Prisma.TransactionClient, routerId: string, backend: string | null): Promise<void> {
  const key = await tx.routerKey.findUnique({ where: { routerId }, select: { teamId: true, user: { select: { id: true, role: true, extraRoles: true } } } });
  const open = await tx.backendKey.findMany({ where: { routerId, removedAt: null }, select: { id: true, backend: true, userId: true, teamId: true } });
  const [userId, teamId] = [key?.user?.id ?? null, key?.teamId ?? null];
  const same = open.find((row) => backend !== null && row.backend === backend && row.userId === userId && row.teamId === teamId);
  const now = new Date();
  await tx.backendKey.updateMany({ where: { id: { in: open.filter((row) => row !== same).map(({ id }) => id) } }, data: { removedAt: now } });
  if (backend && !same) await tx.backendKey.create({ data: { routerId, backend, userId, teamId, fellow: key?.user ? rolesOf(key.user).includes("FELLOW") : false, addedAt: now } });
}

/** After the router said that a key has this account now, or none of its own. */
export const recordBackendOf = (db: Db, routerId: string, backend: string | null): Promise<void> => recordBackendsOf(db, [routerId], backend);
/** The same for several keys: all of them or none. */
export const recordBackendsOf = (db: Db, routerIds: readonly string[], backend: string | null): Promise<void> =>
  db.$transaction(
    async (tx) => {
      // The same lock as linkKey, so there's never a row for the person who had the key before.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
      for (const routerId of routerIds) await recordBackendIn(tx, routerId, backend);
    },
    { timeout: 30_000 },
  );

/** After a key went to someone else. The caller has the lock. */
export async function recordNewHolder(tx: Prisma.TransactionClient, routerId: string): Promise<void> {
  const open = await tx.backendKey.findFirst({ where: { routerId, removedAt: null }, select: { backend: true } });
  if (open) await recordBackendIn(tx, routerId, open.backend);
}

/** The ones among these keys that use an EPL partner's account, by our own record. */
export async function keysOnPartners(db: Db, routerIds: readonly string[]): Promise<Set<string>> {
  if (routerIds.length === 0) return new Set();
  const open = await db.backendKey.findMany({ where: { routerId: { in: [...routerIds] }, removedAt: null }, select: { routerId: true, backend: true } });
  const owned = await db.backendOwner.findMany({ where: { backend: { in: open.map(({ backend }) => backend) }, kind: "PARTNER", user: { status: "ACTIVE", ...hasRole("EPL_PARTNER") } }, select: { backend: true } });
  return new Set(open.filter(({ backend }) => owned.some((one) => one.backend === backend)).map(({ routerId }) => routerId));
}

/** The account this key uses by our own record, when someone else than CTP owns it. */
export async function ownedAccountOf(tx: Prisma.TransactionClient, routerId: string): Promise<{ backend: string; /** The one on staff who owns it. Null when it's a partner's. */ staff: string | null } | null> {
  const open = await tx.backendKey.findFirst({ where: { routerId, removedAt: null }, select: { backend: true } });
  const owner = open && (await tx.backendOwner.findFirst({ where: { backend: open.backend }, select: { kind: true, userId: true } }));
  return owner ? { backend: open.backend, staff: owner.kind === "STAFF" ? owner.userId : null } : null;
}
