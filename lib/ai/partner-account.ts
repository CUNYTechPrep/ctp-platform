// What an EPL partner sees of the account they pay for, and what a fellow is told about it.
//
// A partner gets the account's limits, a rounded share of its use (lib/ai/account-usage.ts) and the names of
// the fellows who use it. Never an email, a key's id or name, an exact amount of this month, how much one person
// spent or could spend, or anything from the audit log. All of that is left out here, before anything goes to a page.
// Server only.

import type { Db } from "../auth/store";
import { NO_NAME } from "../profiles/name";
import { rolesOf } from "../roles";
import { loadMonths, loadShare, type FinishedMonth, type Share } from "./account-usage";
import { ownedBy } from "./backend-owners";
import { backendName, type Backend, type Backends } from "./backends";
import type { CodeUse } from "./code-use";
import type { Router } from "./create-router-key";

const GONE = "Someone whose account is gone";
const MOST_HISTORY = 200;
/** Days, without the time. */
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dayOf = (date: Date) => DAY.format(date);

export type PartnerFellow = { name: string; /** Like 2027-03-01. Null when it was set in the router itself, which has no dates. */ since: string | null };
export type PartnerEvent = { /** Like 2027-03-01. */ day: string; name: string; added: boolean };
export type PartnerAccount = {
  /** The router's id, for the address. */
  id: string;
  name: string;
  share: Share;
  /** The months that are over. Null when they aren't available. */
  months: FinishedMonth[] | null;
  ctpLimit: number | null;
  ownLimit: number | null;
  holds: number | null;
  /** All keys together could use more than the limit. How much more is for staff. */
  tooLow: boolean;
  fellows: PartnerFellow[];
  /** People who aren't fellows, like a TA, and keys that aren't linked to anyone. */
  others: number;
  /** The newest first. */
  history: PartnerEvent[];
};
export type PartnerPage =
  /** Staff haven't made them an owner. */
  | { state: "none" }
  | { state: "unavailable" }
  /** The address has an account that isn't theirs, or doesn't exist. They look the same. */
  | { state: "not-theirs" }
  | { state: "ok"; account: PartnerAccount; /** All of theirs, to pick from. */ accounts: { id: string; name: string }[] };

const person = { select: { id: true, name: true, status: true, role: true, extraRoles: true } } as const;
const nameOf = (user: { name: string; status: string } | null) => (!user || user.status === "CLOSED" ? GONE : user.name.trim() || NO_NAME);

/** When each key stopped or stops for good, as far as the router says. */
function ends(use: CodeUse, now: Date): { off: ReadonlySet<string>; expired: ReadonlyMap<string, Date> } {
  const all = use.state === "ok" ? [...use.keys, ...use.models] : [];
  return { off: new Set(all.filter(({ state }) => state === "off").map(({ id }) => id)), expired: new Map(all.flatMap(({ id, expires }) => (expires && new Date(expires) <= now ? [[id, new Date(expires)] as const] : []))) };
}

type Sources = { /** With the token for the accounts. */ router: Router | null; /** With the token for the usage reports. */ usage: Router | null; use: CodeUse; now: Date; fetcher?: typeof fetch };

export async function loadPartnerPage(db: Db, { userId, account: picked }: { userId: string; /** From the address. */ account?: string }, { router, usage, use, now, fetcher = fetch }: Sources): Promise<PartnerPage> {
  const owned = await ownedBy(db, router, userId, fetcher);
  if (owned.state !== "ok") return { state: picked && !owned.ids.includes(picked) ? "not-theirs" : "unavailable" };
  const mine = owned.backends;
  const backend = picked ? mine.find(({ id }) => id === picked) : mine[0];
  const since = backend && owned.since.get(backend.id);
  if (!backend || !since) return { state: picked ? "not-theirs" : "none" };
  const [share, months, people] = await Promise.all([loadShare(db, usage, { backend: backend.id, limit: backend.holds, now }, fetcher), loadMonths(db, usage, { backend: backend.id, since, now }, fetcher), loadPeople(db, backend, use, since, now)]);
  const { id, limit: ctpLimit, ownerLimit: ownLimit, holds, over } = backend;
  return { state: "ok", account: { id, name: backendName(backend), share, months, ctpLimit, ownLimit, holds, tooLow: over > 0, ...people }, accounts: mine.map((one) => ({ id: one.id, name: backendName(one) })) };
}

/** `since` is when the reader became an owner. What was over by then isn't for them. */
async function loadPeople(db: Db, backend: Backend, use: CodeUse, since: Date, now: Date): Promise<Pick<PartnerAccount, "fellows" | "others" | "history">> {
  const { off, expired } = ends(use, now);
  const keys = (backend.account?.keys ?? []).filter((key) => !off.has(key) && !expired.has(key));
  const [holders, open, rows] = await Promise.all([
    db.routerKey.findMany({ where: { routerId: { in: keys } }, select: { routerId: true, user: person } }),
    db.backendKey.findMany({ where: { backend: backend.id, routerId: { in: keys }, removedAt: null }, select: { routerId: true, userId: true, fellow: true, addedAt: true } }),
    db.backendKey.findMany({ where: { backend: backend.id, fellow: true, OR: [{ removedAt: null }, { removedAt: { gte: since } }] }, orderBy: [{ addedAt: "desc" }, { id: "desc" }], take: MOST_HISTORY, select: { routerId: true, addedAt: true, removedAt: true, user: person } }),
  ]);
  const fellows = new Map<string, PartnerFellow>();
  const others = new Set<string>();
  for (const key of keys) {
    const user = holders.find(({ routerId }) => routerId === key)?.user;
    const row = open.find(({ routerId, userId }) => routerId === key && userId === user?.id);
    if (!user || !(row?.fellow || rolesOf(user).includes("FELLOW"))) {
      others.add(user?.id ?? key);
      continue;
    }
    // Someone with two keys is there once, from the first one on.
    const days = [fellows.get(user.id)?.since, row && dayOf(row.addedAt)].filter((day) => typeof day === "string").sort();
    fellows.set(user.id, { name: nameOf(user), since: days[0] ?? null });
  }
  const history = rows
    .flatMap(({ routerId, addedAt, removedAt, user }) => {
      const name = nameOf(user);
      const until = removedAt ?? expired.get(routerId);
      return [{ at: addedAt, name, added: true }, ...(until ? [{ at: until, name, added: false }] : [])];
    })
    .filter(({ at }) => at >= since)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, MOST_HISTORY)
    .map(({ at, name, added }): PartnerEvent => ({ day: dayOf(at), name, added }));
  return { fellows: [...fellows.values()].sort((a, b) => a.name.localeCompare(b.name)), others: others.size, history };
}

/**
 * For the fellow's own page: whether a partner can see their name, and from when. It's the same rule as the list
 * that the partner gets. Null when no partner can.
 */
export async function loadPartnerNotice(db: Db, userId: string, readBackends: () => Promise<Backends>): Promise<{ since: string | null } | null> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, routerKeys: { select: { routerId: true } }, backendKeys: { where: { removedAt: null }, orderBy: { addedAt: "asc" }, select: { backend: true, routerId: true, fellow: true, addedAt: true } } } });
  if (!user || user.routerKeys.length === 0) return null;
  const isFellow = rolesOf(user).includes("FELLOW");
  const backends = await readBackends();
  if (backends.state !== "ok") {
    // Without the router, our own record is the best there is.
    const rows = user.backendKeys.filter(({ fellow }) => fellow || isFellow);
    const owned = await db.backendOwner.findMany({ where: { backend: { in: rows.map(({ backend }) => backend) } }, select: { backend: true } });
    const row = rows.find(({ backend }) => owned.some((one) => one.backend === backend));
    return row ? { since: dayOf(row.addedAt) } : null;
  }
  const seen = backends.backends.flatMap(({ id, account }) => (account?.partner ? user.routerKeys.filter(({ routerId }) => account.keys.includes(routerId)).map(({ routerId }) => user.backendKeys.find((row) => row.backend === id && row.routerId === routerId) ?? null) : []));
  if (!seen.some((row) => row?.fellow || isFellow)) return null;
  const first = seen.flatMap((row) => (row ? [row.addedAt] : [])).sort((a, b) => a.getTime() - b.getTime())[0];
  return { since: first ? dayOf(first) : null };
}
