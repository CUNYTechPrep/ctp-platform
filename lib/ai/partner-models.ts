// What an EPL partner sees of the backends they brought. Never a key of a fellow, and never what one fellow uses. Server only.

import type { Db } from "../auth/store";
import { BROUGHT } from "./brought";
import type { Brought, BroughtBackend } from "./brought-backends";
import { partnersOfTeam, projectsOf } from "./brought-keys";
import { dayInNewYork } from "./key-dates";

export type PartnerModel = { name: string; model: string; limit: number | null };
export type PartnerBackend = Pick<BroughtBackend, "short" | "name" | "status" | "format" | "address" | "host" | "extras" | "last4" | "canOffer" | "limit" | "ownerLimit" | "keyLimit" | "ownerKeyLimit" | "over"> & { models: PartnerModel[]; /** Tokens this month, of everyone together. */ used: number; /** Who has a key for it now, by name. */ fellows: { name: string; since: string }[]; /** The teams whose hosted project has one. */ teams: { name: string; since: string }[] };
export type PartnerModelsPage = { state: "off" } | { state: "unavailable" } | { state: "ok"; ready: boolean; backends: PartnerBackend[] };

/** `readMine` is readBrought() for only this owner. */
export async function loadPartnerModels(db: Db, ownerId: string, readMine: () => Promise<Brought>, now = new Date()): Promise<PartnerModelsPage> {
  const brought = await readMine();
  if (brought.state !== "ok") return { state: brought.state };
  const mine = brought.backends.filter(({ owner, status }) => owner === ownerId && status !== "deleted");
  const rows = mine.length === 0 ? [] : await db.backendKey.findMany({ where: { backend: { in: mine.map(({ id }) => id), startsWith: BROUGHT }, removedAt: null }, orderBy: { addedAt: "asc" }, select: { backend: true, userId: true, teamId: true, addedAt: true, user: { select: { name: true, status: true } } } });
  const linked = new Map<string, string>();
  for (const teamId of new Set(rows.flatMap((row) => (row.teamId ? [row.teamId] : [])))) {
    const team = (await partnersOfTeam(db, teamId, now)).includes(ownerId) && (await db.team.findUnique({ where: { id: teamId }, select: { name: true } }));
    if (team) linked.set(teamId, team.name);
  }
  const theirs = new Set<string>();
  for (const userId of new Set(rows.filter(({ userId }) => userId !== null).map((row) => row.userId!))) if ((await projectsOf(db, userId, now)).some(({ partnerId }) => partnerId === ownerId)) theirs.add(userId);
  return {
    state: "ok",
    ready: brought.ready,
    backends: mine.map((backend) => {
      const { short, name, status, format, address, host, extras, last4, canOffer, limit, ownerLimit, keyLimit, ownerKeyLimit, over, offers, used, id } = backend;
      const own = rows.filter((row) => row.backend === id);
      const fellows = own.filter(({ userId }) => userId !== null && theirs.has(userId));
      // One line for each team, from its first key. It can have some for staging and for production.
      const teams = new Map<string, string>();
      for (const { teamId, addedAt } of own) if (teamId && linked.has(teamId) && !teams.has(teamId)) teams.set(teamId, dayInNewYork(addedAt));
      return {
        short, name, status, format, address, host, extras, last4, canOffer, limit, ownerLimit, keyLimit, ownerKeyLimit, over, used,
        models: offers.map(({ name, model, limit }) => ({ name, model, limit })),
        fellows: fellows.map(({ user, addedAt }) => ({ name: user?.name.trim() || "Someone without a name", since: dayInNewYork(addedAt) })),
        teams: [...teams].map(([id, since]) => ({ name: linked.get(id)!, since })),
      };
    }),
  };
}
