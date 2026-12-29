// What an EPL partner sees of the backends they brought. Never a key of a fellow, and never what one fellow uses. Server only.

import type { Db } from "../auth/store";
import { BROUGHT, usedInWords } from "./brought";
import type { Brought, BroughtBackend } from "./brought-backends";
import { projectsOf } from "./brought-keys";
import { dayInNewYork } from "./key-dates";

export type PartnerModel = { name: string; model: string; limit: number | null };
export type PartnerBackend = Pick<BroughtBackend, "short" | "name" | "status" | "format" | "address" | "host" | "last4" | "canOffer" | "limit" | "ownerLimit" | "keyLimit" | "ownerKeyLimit" | "over"> & { models: PartnerModel[]; used: string; /** Who has a key for it now, by name. */ fellows: { name: string; since: string }[] };
export type PartnerModelsPage = { state: "off" } | { state: "unavailable" } | { state: "ok"; ready: boolean; backends: PartnerBackend[] };

const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/** `brought` is only this owner's, from readBrought(). */
export async function loadPartnerModels(db: Db, ownerId: string, brought: Brought, now = new Date()): Promise<PartnerModelsPage> {
  if (brought.state !== "ok") return { state: brought.state };
  const mine = brought.backends.filter(({ owner, status }) => owner === ownerId && status !== "deleted");
  const rows = mine.length === 0 ? [] : await db.backendKey.findMany({ where: { backend: { in: mine.map(({ id }) => id), startsWith: BROUGHT }, userId: { not: null }, OR: [{ removedAt: null }, { removedAt: { gte: monthStart(now) } }] }, orderBy: { addedAt: "asc" }, select: { backend: true, userId: true, addedAt: true, removedAt: true, user: { select: { name: true, status: true } } } });
  const theirs = new Set<string>();
  for (const userId of new Set(rows.filter(({ removedAt }) => removedAt === null).map((row) => row.userId!))) if ((await projectsOf(db, userId, now)).some(({ partnerId }) => partnerId === ownerId)) theirs.add(userId);
  return {
    state: "ok",
    ready: brought.ready,
    backends: mine.map((backend) => {
      const { short, name, status, format, address, host, last4, canOffer, limit, ownerLimit, keyLimit, ownerKeyLimit, over, offers, used, id } = backend;
      const own = rows.filter((row) => row.backend === id);
      const fellows = own.filter(({ userId, removedAt }) => removedAt === null && theirs.has(userId!));
      return {
        short, name, status, format, address, host, last4, canOffer, limit, ownerLimit, keyLimit, ownerKeyLimit, over,
        models: offers.map(({ name, model, limit }) => ({ name, model, limit })),
        used: usedInWords(used, new Set(own.map(({ userId }) => userId)).size),
        fellows: fellows.map(({ user, addedAt }) => ({ name: user?.name.trim() || "Someone without a name", since: dayInNewYork(addedAt) })),
      };
    }),
  };
}
