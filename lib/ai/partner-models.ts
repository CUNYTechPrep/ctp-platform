// What an EPL partner sees of the backends they brought. Never a key of a fellow, and never what one fellow uses. Server only.

import type { Db } from "../auth/store";
import { BROUGHT, ENOUGH_FELLOWS, inWholeMillions, usedInWords } from "./brought";
import type { Brought, BroughtBackend } from "./brought-backends";
import { partnersOfTeam, projectsOf } from "./brought-keys";
import { troubleOf, troublesOf, type NamedTrouble } from "./brought-trouble";
import { dayInNewYork } from "./key-dates";
import type { KeyUse30 } from "./router-usage";

export type PartnerModel = { name: string; model: string; limit: number | null };
export type PartnerBackend = Pick<BroughtBackend, "short" | "name" | "status" | "format" | "address" | "host" | "last4" | "canOffer" | "limit" | "ownerLimit" | "keyLimit" | "ownerKeyLimit" | "over"> & { models: PartnerModel[]; used: string; /** Who has a key for it now, by name. */ fellows: { name: string; since: string }[]; /** The teams whose hosted project has one. */ teams: { name: string; since: string }[] };
export type PartnerModelsPage = { state: "off" } | { state: "unavailable" } | { state: "ok"; ready: boolean; backends: PartnerBackend[] };

const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

type KeyRow = { routerId: string; userId: string | null; fellow: boolean };
const AT_ONCE = 10;
/** How many fellows used one of these keys this month, in UTC like the router. It stops at enough. A key that the router says nothing about counts for nobody. */
async function fellowsWhoUsed(rows: readonly KeyRow[], readUse: ReadUse, now: Date): Promise<number> {
  const keys = rows.filter(({ userId, fellow }) => userId !== null && fellow);
  const used = new Set<string>();
  // Too few have a key, so there's nothing to ask.
  if (new Set(keys.map(({ userId }) => userId)).size < ENOUGH_FELLOWS) return 0;
  const month = now.toISOString().slice(0, 7);
  for (let at = 0; at < keys.length && used.size < ENOUGH_FELLOWS; at += AT_ONCE) {
    await Promise.all(keys.slice(at, at + AT_ONCE).map(async ({ routerId, userId }) => {
      if ((await readUse(routerId))?.lastDay?.startsWith(month)) used.add(userId!);
    }));
  }
  return used.size;
}

/** What one key did, from readKeyUse(). It goes back at least to the first of the month. */
export type ReadUse = (routerId: string) => Promise<KeyUse30 | null>;
/** `readMine` is readBrought() for only this owner. */
export async function loadPartnerModels(db: Db, ownerId: string, readMine: () => Promise<Brought>, readUse: ReadUse, now = new Date()): Promise<PartnerModelsPage> {
  const brought = await readMine();
  if (brought.state !== "ok") return { state: brought.state };
  const mine = brought.backends.filter(({ owner, status }) => owner === ownerId && status !== "deleted");
  const rows = mine.length === 0 ? [] : await db.backendKey.findMany({ where: { backend: { in: mine.map(({ id }) => id), startsWith: BROUGHT }, OR: [{ removedAt: null }, { removedAt: { gte: monthStart(now) } }] }, orderBy: { addedAt: "asc" }, select: { routerId: true, fellow: true, backend: true, userId: true, teamId: true, addedAt: true, removedAt: true, user: { select: { name: true, status: true } } } });
  const linked = new Map<string, string>();
  for (const teamId of new Set(rows.flatMap((row) => (row.teamId && row.removedAt === null ? [row.teamId] : [])))) {
    const team = (await partnersOfTeam(db, teamId, now)).includes(ownerId) && (await db.team.findUnique({ where: { id: teamId }, select: { name: true } }));
    if (team) linked.set(teamId, team.name);
  }
  const theirs = new Set<string>();
  for (const userId of new Set(rows.filter(({ userId, removedAt }) => userId !== null && removedAt === null).map((row) => row.userId!))) if ((await projectsOf(db, userId, now)).some(({ partnerId }) => partnerId === ownerId)) theirs.add(userId);
  const fellowsOf = new Map(await Promise.all(mine.map(async ({ id }) => [id, await fellowsWhoUsed(rows.filter((row) => row.backend === id), readUse, now)] as const)));
  // The total is from after the count, so it's never of fewer fellows than that.
  const after = [...fellowsOf.values()].some((fellows) => fellows >= ENOUGH_FELLOWS) ? await readMine() : brought;
  const totals = new Map(after.state === "ok" ? after.backends.map(({ id, used }) => [id, used]) : []);
  return {
    state: "ok",
    ready: brought.ready,
    backends: mine.map((backend) => {
      const { short, name, status, format, address, host, last4, canOffer, limit, ownerLimit, keyLimit, ownerKeyLimit, over, offers, id } = backend;
      const own = rows.filter((row) => row.backend === id);
      const fellows = own.filter(({ userId, removedAt }) => removedAt === null && userId !== null && theirs.has(userId));
      // One line for each team, from its first key. It can have some for staging and for production.
      const teams = new Map<string, string>();
      for (const { teamId, addedAt, removedAt } of own) if (teamId && removedAt === null && linked.has(teamId) && !teams.has(teamId)) teams.set(teamId, dayInNewYork(addedAt));
      return {
        short, name, status, format, address, host, last4, canOffer, limit, ownerLimit, keyLimit, ownerKeyLimit, over,
        models: offers.map(({ name, model, limit }) => ({ name, model, limit })),
        used: usedInWords(totals.get(id) ?? 0, totals.has(id) ? fellowsOf.get(id)! : 0),
        fellows: fellows.map(({ user, addedAt }) => ({ name: user?.name.trim() || "Someone without a name", since: dayInNewYork(addedAt) })),
        teams: [...teams].map(([id, since]) => ({ name: linked.get(id)!, since })),
      };
    }),
  };
}

/**
 * What stops their backends, for the partner. Partners see totals only from five fellows, so that's when they hear about their own
 * limit too. A refused key, one that's off and CTP's limit they always see. Admins and fellows get troubleOf() as it is.
 */
export async function loadOwnerTroubles(db: Db, ownerId: string, readMine: () => Promise<Brought>, readUse: ReadUse, now = new Date()): Promise<NamedTrouble[]> {
  const theirs = async () => { const brought = await readMine(); return brought.state === "ok" ? brought.backends.filter(({ owner }) => owner === ownerId) : null; };
  const withoutOwn = (backend: BroughtBackend) => ({ ...backend, ownerLimit: null });
  const inMillions = (backend: BroughtBackend) => ({ ...backend, ownerLimit: backend.ownerLimit === null ? null : inWholeMillions(backend.ownerLimit) });
  const mine = await theirs();
  if (!mine) return [];
  const atOwn = mine.filter((backend) => troubleOf(withoutOwn(backend)) === null && troubleOf(inMillions(backend)) !== null).map(({ id }) => id);
  const rows = atOwn.length === 0 ? [] : await db.backendKey.findMany({ where: { backend: { in: atOwn, startsWith: BROUGHT }, OR: [{ removedAt: null }, { removedAt: { gte: monthStart(now) } }] }, select: { routerId: true, userId: true, fellow: true, backend: true } });
  const enough = new Set<string>();
  for (const id of atOwn) if ((await fellowsWhoUsed(rows.filter((row) => row.backend === id), readUse, now)) >= ENOUGH_FELLOWS) enough.add(id);
  // The total is from after the count, so it's never of fewer fellows than that.
  const after = enough.size > 0 ? await theirs() : null;
  return troublesOf(after ? after.map((backend) => (enough.has(backend.id) ? inMillions(backend) : withoutOwn(backend))) : mine.map(withoutOwn));
}
