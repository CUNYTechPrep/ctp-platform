// From when to when each key used an account of its own (`backend_keys`). The router says which
// one a key uses now, and only this has the dates. Server only.

import type { Prisma } from "../../generated/prisma/client";
import type { Db, Tx } from "../auth/store";
import { rolesOf } from "../roles";
import type { Backends, ToldOwner } from "./backends";
import { BROUGHT } from "./brought";
import { canOwn } from "./owner-rows";

/** Which account each of these keys has now. Null for none of its own. */
export type KeyBackends = ReadonlyMap<string, string | null>;
const OPEN = { id: true, routerId: true, backend: true, userId: true, teamId: true } as const;

/** Ends what's over and starts what's new. A new row for another account, and for another owner of the same key. It takes the same few queries for one key and for hundreds. */
async function recordAll(tx: Tx, now: KeyBackends): Promise<void> {
  const routerId = { in: [...now.keys()] };
  const keys = new Map((await tx.routerKey.findMany({ where: { routerId }, select: { routerId: true, teamId: true, user: { select: { id: true, role: true, extraRoles: true } } } })).map((key) => [key.routerId, key]));
  const open = await tx.backendKey.findMany({ where: { routerId, removedAt: null }, select: OPEN });
  const at = new Date();
  const [stay, start] = [new Set<string>(), [] as Prisma.BackendKeyCreateManyInput[]];
  for (const [id, backend] of now) {
    if (backend === null) continue;
    const key = keys.get(id);
    const [userId, teamId] = [key?.user?.id ?? null, key?.teamId ?? null];
    const same = open.find((row) => row.routerId === id && row.backend === backend && row.userId === userId && row.teamId === teamId);
    if (same) stay.add(same.id);
    else start.push({ routerId: id, backend, userId, teamId, fellow: key?.user ? rolesOf(key.user).includes("FELLOW") : false, addedAt: at });
  }
  await tx.backendKey.updateMany({ where: { id: { in: open.filter(({ id }) => !stay.has(id)).map(({ id }) => id) } }, data: { removedAt: at } });
  await tx.backendKey.createMany({ data: start });
}
export const recordBackendIn = (tx: Tx, routerId: string, backend: string | null): Promise<void> => recordAll(tx, new Map([[routerId, backend]]));
/** The keys whose open record says something else than the router, with what it says. */
export async function notRecorded(db: Db, now: KeyBackends): Promise<Map<string, string[]>> {
  const open = await db.backendKey.findMany({ where: { routerId: { in: [...now.keys()] }, removedAt: null }, select: OPEN });
  const said = [...now].map(([id, backend]) => ({ id, backend, all: open.filter(({ routerId }) => routerId === id).map((row) => row.backend) }));
  return new Map(said.filter(({ backend, all }) => all.join() !== (backend ?? "")).map(({ id, all }) => [id, all]));
}

/** After the router said that a key has this account now, or none of its own. */
export const recordBackendOf = (db: Db, routerId: string, backend: string | null): Promise<void> => recordBackendsOf(db, new Map([[routerId, backend]]));
/** The same for several keys: all of them or none. */
export const recordBackendsOf = (db: Db, now: KeyBackends): Promise<void> =>
  db.$transaction(async (tx) => {
    // The same lock as linkKey, so there's never a row for the person who had the key before.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
    await recordAll(tx, now);
  });

/** After a key went to someone else. The caller has the lock. */
export async function recordNewHolder(tx: Tx, routerId: string): Promise<void> {
  const open = await tx.backendKey.findFirst({ where: { routerId, removedAt: null }, select: { backend: true } });
  if (open) await recordBackendIn(tx, routerId, open.backend);
}

/** Whether a key is for a backend that a partner brought (brought-keys.ts). It never moves to another one, so also a row from before counts. */
const onBrought = (routerIds: readonly string[]) => ({ routerId: { in: [...routerIds] }, backend: { startsWith: BROUGHT } });
/** Without the keys for a backend that a partner brought. Those have limits of their own, and never move. */
export async function withoutBrought<Key extends { routerId: string }>(db: Pick<Db | Tx, "backendKey">, keys: readonly Key[]): Promise<Key[]> {
  if (keys.length === 0) return [];
  const rows = await db.backendKey.findMany({ where: onBrought(keys.map(({ routerId }) => routerId)), select: { routerId: true } });
  return keys.filter(({ routerId }) => !rows.some((row) => row.routerId === routerId));
}
export const isBrought = async (db: Db | Tx, routerId: string) => (await db.backendKey.count({ where: onBrought([routerId]) })) > 0;

/** The ones among these keys that use an EPL partner's account, by our own record. For staff's lists. */
export async function keysOnPartners(db: Db, routerIds: readonly string[]): Promise<Set<string>> {
  if (routerIds.length === 0) return new Set();
  const open = await db.backendKey.findMany({ where: { routerId: { in: [...routerIds] }, removedAt: null }, select: { routerId: true, backend: true } });
  const owned = await db.backendOwner.findMany({ where: { backend: { in: open.map(({ backend }) => backend) }, kind: "PARTNER", user: canOwn("PARTNER") }, select: { backend: true } });
  return new Set(open.flatMap(({ routerId, backend }) => (backend.startsWith(BROUGHT) || owned.some((one) => one.backend === backend) ? [routerId] : [])));
}

/**
 * Whose backend each of these keys uses, for the person who uses them. A key on CTP's or on their own isn't in it. The router says
 * where a key is, and without an answer our own record does. An owner counts whatever became of their role or their account:
 * the account at the provider is still theirs.
 */
export async function ownersToTell(db: Db, userId: string, routerIds: readonly string[], readBackends: () => Promise<Backends>): Promise<Map<string, { backend: string; owner: ToldOwner }>> {
  if (routerIds.length === 0) return new Map();
  const now = await readBackends();
  const on =
    now.state === "ok"
      ? now.backends.flatMap(({ id, account }) => (account?.partner ? account.keys.filter((key) => routerIds.includes(key)).map((routerId) => ({ routerId, backend: id })) : []))
      : await db.backendKey.findMany({ where: { routerId: { in: [...routerIds] }, removedAt: null }, select: { routerId: true, backend: true } });
  const rows = on.length === 0 ? [] : await db.backendOwner.findMany({ where: { backend: { in: on.map(({ backend }) => backend) } }, select: { backend: true, kind: true, userId: true } });
  return new Map(on.flatMap(({ routerId, backend }) => {
    const owners = rows.filter((row) => row.backend === backend);
    const others = owners.filter((row) => row.userId !== userId);
    // Without the router we can't tell a backend without an owner from one of CTP's.
    const owner = others.some(({ kind }) => kind === "PARTNER") ? "PARTNER" : others.length > 0 ? "STAFF" : owners.length === 0 && now.state === "ok" ? "OTHER" : null;
    return owner ? [[routerId, { backend, owner }] as const] : [];
  }));
}

/** The account this key uses by our own record, when someone else than CTP owns it. */
export async function ownedAccountOf(tx: Tx, routerId: string): Promise<{ backend: string; /** The one on staff who owns it. Null when it's a partner's. */ staff: string | null } | null> {
  const open = await tx.backendKey.findFirst({ where: { routerId, removedAt: null }, select: { backend: true } });
  const owner = open && (await tx.backendOwner.findFirst({ where: { backend: open.backend }, select: { kind: true, userId: true } }));
  return owner ? { backend: open.backend, staff: owner.kind === "STAFF" ? owner.userId : null } : null;
}
