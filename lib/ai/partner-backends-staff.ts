// What Admins see of the backends that EPL partners brought. Server only.

import type { Db } from "../auth/store";
import { isPartner } from "../cohorts/partners";
import { waitForLimits, type Brought, type BroughtBackend } from "./brought-backends";
import { lostKeys } from "./brought-keys";
import { troublesOf, type NamedTrouble } from "./brought-trouble";

export type StaffBackend = Pick<BroughtBackend, "short" | "name" | "ownerKind" | "status" | "format" | "address" | "host" | "extras" | "setup" | "last4" | "limit" | "ownerLimit" | "keyLimit" | "ownerKeyLimit" | "used" | "over"> & { owner: string; /** The owner isn't a partner here anymore, so an Admin can delete it. */ ownerLeft: boolean; /** Its owner can't pick models until an Admin sets its limits. */ waits: boolean; keys: number; models: { name: string; model: string; limit: number | null; keys: number }[] };
export type StaffBackendsPage = { state: "off" } | { state: "unavailable" } | { state: "ok"; /** The router takes new keys. */ ready: boolean; backends: StaffBackend[]; /** Keys whose fellow isn't on the project anymore, and that still have to be turned off. */ lost: number; /** The ones that don't work now. */ troubles: NamedTrouble[] };

export async function loadStaffBackends(db: Db, brought: Brought, now = new Date()): Promise<StaffBackendsPage> {
  if (brought.state !== "ok") return { state: brought.state };
  const there = brought.backends.filter(({ status }) => status !== "deleted");
  const ids = [...new Set(there.map(({ owner }) => owner))];
  const [people, active, open, lost, waits] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, status: true } }),
    db.user.findMany({ where: { id: { in: ids }, ...isPartner() }, select: { id: true } }),
    db.backendKey.findMany({ where: { backend: { in: there.map(({ id }) => id) }, removedAt: null }, select: { backend: true, routerId: true } }),
    lostKeys(db, brought.backends, now),
    waitForLimits(db, brought.backends),
  ]);
  return {
    state: "ok",
    ready: brought.ready,
    lost: lost.length,
    troubles: troublesOf(there),
    backends: there.map(({ short, name, owner, ownerKind, status, format, address, host, extras, setup, last4, limit, ownerLimit, keyLimit, ownerKeyLimit, used, over, offers, id }) => {
      const person = people.find((one) => one.id === owner);
      const works = open.filter(({ backend }) => backend === id).map(({ routerId }) => routerId);
      return { short, name, ownerKind, status, format, address, host, extras, setup, last4, limit, ownerLimit, keyLimit, ownerKeyLimit, used, over, owner: person && person.status !== "CLOSED" ? person.name.trim() || "Someone without a name" : "Someone whose account is gone", ownerLeft: !active.some((one) => one.id === owner), waits: waits.has(short), keys: works.length, models: offers.map((offer) => ({ name: offer.name, model: offer.model, limit: offer.limit, keys: offer.keys.filter((key) => works.includes(key)).length })) };
    }),
  };
}
