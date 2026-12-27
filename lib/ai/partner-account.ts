// What an EPL partner sees of the account they own, and what a fellow is told about it.
//
// A partner gets the account's limits, a rounded share of its use (lib/ai/account-usage.ts) and the names of
// the fellows and teams of their own cohorts who use it (lib/cohorts/partners.ts). Never an email, a key's id or name, an exact amount of this month, how much one person
// spent or could spend, or who on staff did something. From the audit log they get only what lib/ai/account-changes.ts
// picks. All the rest is left out here, before anything goes to a page.
// Server only.

import type { Db } from "../auth/store";
import { accountsThatSee, cohortsOfPartner, fellowsOfPartner, teamsInCohortsOf } from "../cohorts/partners";
import { NO_NAME } from "../profiles/name";
import { rolesOf } from "../roles";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { loadMonths, loadShare, type FinishedMonth, type Share } from "./account-usage";
import { loadAccountChanges, type AccountChange, type ChangeAt, type ChangeKind } from "./account-changes";
import { ownedBy } from "./backend-owners";
import { backendName, type Backend, type Backends } from "./backends";
import type { CodeUse } from "./code-use";
import type { Router } from "./create-router-key";

const GONE = "someone whose account is gone";
const MOST_HISTORY = 200;
/** Days, without the time. */
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dayOf = (date: Date) => DAY.format(date);

export type PartnerFellow = { name: string; /** Like 2027-03-01. Null when it was set in the router itself, which has no dates. */ since: string | null };
/** A team whose key uses it. Who is on it isn't part of this. */
export type PartnerTeamKey = PartnerFellow & { /** Its cohort and semester. */ cohort: string };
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
  /** The cohorts they work with now. */
  cohorts: string[];
  /** Only the fellows of those cohorts. */
  fellows: PartnerFellow[];
  /** The teams of those cohorts with a key of their own on it. */
  teams: PartnerTeamKey[];
  /** Everyone else: a TA, a fellow or a team of another cohort, and keys that aren't linked to anyone. */
  others: number;
  /** The newest first. */
  changes: AccountChange[];
  /** The kind of changes that's picked, or null for all. */
  picked: ChangeKind | null;
};
export type PartnerPage =
  /** Staff haven't made them an owner. */
  | { state: "none" }
  | { state: "unavailable" }
  /** The address has an account that isn't theirs, or doesn't exist. They look the same. */
  | { state: "not-theirs" }
  | { state: "ok"; account: PartnerAccount; /** All of theirs, to pick from. */ accounts: { id: string; name: string }[] };

const person = { select: { id: true, name: true, status: true, role: true, extraRoles: true } } as const;
const team = { select: { id: true, name: true, semester: { select: SEMESTER_NAME } } } as const;
const nameOf = (user: { name: string; status: string } | null) => (!user || user.status === "CLOSED" ? GONE : user.name.trim() || NO_NAME);

/** When each key stopped or stops for good, as far as the router says. */
function ends(use: CodeUse, now: Date): { off: ReadonlySet<string>; expired: ReadonlyMap<string, Date> } {
  const all = use.state === "ok" ? [...use.keys, ...use.models] : [];
  return { off: new Set(all.filter(({ state }) => state === "off").map(({ id }) => id)), expired: new Map(all.flatMap(({ id, expires }) => (expires && new Date(expires) <= now ? [[id, new Date(expires)] as const] : []))) };
}

type Sources = { /** With the token for the accounts. */ router: Router | null; /** With the token for the usage reports. */ usage: Router | null; use: CodeUse; now: Date; fetcher?: typeof fetch };

export async function loadPartnerPage(db: Db, { userId, account: picked, changes: kind = null }: { userId: string; /** From the address. */ account?: string; changes?: ChangeKind | null }, { router, usage, use, now, fetcher = fetch }: Sources): Promise<PartnerPage> {
  const owned = await ownedBy(db, router, userId, fetcher);
  if (owned.state !== "ok") return { state: picked && !owned.ids.includes(picked) ? "not-theirs" : "unavailable" };
  const mine = owned.backends;
  const backend = picked ? mine.find(({ id }) => id === picked) : mine[0];
  const since = backend && owned.since.get(backend.id);
  if (!backend || !since) return { state: picked ? "not-theirs" : "none" };
  const [share, months, { history, ...people }, cohorts, settings] = await Promise.all([loadShare(db, usage, { backend: backend.id, limit: backend.holds, now }, fetcher), loadMonths(db, usage, { backend: backend.id, since, now }, fetcher), loadPeople(db, backend, use, { partnerId: userId, since, now }), cohortsOfPartner(db, userId, now), loadAccountChanges(db, backend.id, { userId, since })]);
  const changes = [...history, ...settings].filter((change) => kind === null || change.kind === kind).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, MOST_HISTORY).map(({ at, kind, text }) => ({ day: dayOf(at), kind, text }));
  const { id, limit: ctpLimit, ownerLimit: ownLimit, holds, over } = backend;
  return { state: "ok", account: { id, name: backendName(backend), share, months, ctpLimit, ownLimit, holds, tooLow: over > 0, cohorts, changes, picked: kind, ...people }, accounts: mine.map((one) => ({ id: one.id, name: backendName(one) })) };
}

/** `since` is when the reader became an owner. What was over by then isn't for them. */
async function loadPeople(db: Db, backend: Backend, use: CodeUse, { partnerId, since, now }: { partnerId: string; since: Date; now: Date }): Promise<Pick<PartnerAccount, "fellows" | "teams" | "others"> & { history: ChangeAt[] }> {
  const { off, expired } = ends(use, now);
  const keys = (backend.account?.keys ?? []).filter((key) => !off.has(key) && !expired.has(key));
  const [holders, open, rows] = await Promise.all([
    db.routerKey.findMany({ where: { routerId: { in: keys } }, select: { routerId: true, user: person, team } }),
    db.backendKey.findMany({ where: { backend: backend.id, routerId: { in: keys }, removedAt: null }, select: { routerId: true, userId: true, teamId: true, fellow: true, addedAt: true } }),
    db.backendKey.findMany({ where: { backend: backend.id, AND: [{ OR: [{ fellow: true }, { teamId: { not: null } }] }, { OR: [{ removedAt: null }, { removedAt: { gte: since } }] }] }, orderBy: [{ addedAt: "desc" }, { id: "desc" }], take: MOST_HISTORY, select: { routerId: true, addedAt: true, removedAt: true, user: person, team } }),
  ]);
  const [theirs, theirTeams] = await Promise.all([
    fellowsOfPartner(db, partnerId, [...holders, ...rows].flatMap(({ user }) => user?.id ?? []), now),
    teamsInCohortsOf(db, partnerId, [...holders, ...rows].flatMap(({ team }) => team?.id ?? []), now),
  ]);
  const fellows = new Map<string, PartnerFellow>();
  const teams = new Map<string, PartnerTeamKey>();
  const others = new Set<string>();
  // Someone with two keys is there once, from the first one on.
  const first = (...days: (string | null | undefined)[]) => days.filter((day) => typeof day === "string").sort()[0] ?? null;
  for (const key of keys) {
    const { user = null, team = null } = holders.find(({ routerId }) => routerId === key) ?? {};
    if (team) {
      const since = open.find(({ routerId, teamId }) => routerId === key && teamId === team.id)?.addedAt;
      if (theirTeams.has(team.id)) teams.set(team.id, { name: team.name, cohort: semesterName(team.semester), since: first(teams.get(team.id)?.since, since && dayOf(since)) });
      else others.add(team.id);
      continue;
    }
    const row = open.find(({ routerId, userId }) => routerId === key && userId === user?.id);
    if (!user || !theirs.has(user.id) || !(row?.fellow || rolesOf(user).includes("FELLOW"))) {
      others.add(user?.id ?? key);
      continue;
    }
    fellows.set(user.id, { name: nameOf(user), since: first(fellows.get(user.id)?.since, row && dayOf(row.addedAt)) });
  }
  const history = rows
    // Someone whose account is gone has no name here anymore, and no cohort to ask about.
    .filter(({ user, team }) => (team ? theirTeams.has(team.id) : !user || user.status === "CLOSED" || theirs.has(user.id)))
    .flatMap(({ routerId, addedAt, removedAt, user, team }) => {
      const name = team ? `the team ${team.name}` : nameOf(user);
      const until = removedAt ?? expired.get(routerId);
      return [{ at: addedAt, name, added: true }, ...(until ? [{ at: until, name, added: false }] : [])];
    })
    .filter(({ at }) => at >= since)
    .map(({ at, name, added }): ChangeAt => ({ at, kind: "fellows", text: `CTP ${added ? "added" : "removed"} ${name}` }));
  const byName = (a: PartnerFellow, b: PartnerFellow) => a.name.localeCompare(b.name);
  return { fellows: [...fellows.values()].sort(byName), teams: [...teams.values()].sort(byName), others: others.size, history };
}

/**
 * For the fellow's own page: whether a partner owns the backend that their key uses, from when, and whether a partner can see their
 * name. It's the same rule as the list that the partner gets. Null when no partner owns it.
 */
export async function loadPartnerNotice(db: Db, userId: string, readBackends: () => Promise<Backends>, now = new Date()): Promise<{ since: string | null; named: boolean } | null> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, routerKeys: { select: { routerId: true } }, backendKeys: { where: { removedAt: null }, orderBy: { addedAt: "asc" }, select: { backend: true, routerId: true, fellow: true, addedAt: true } } } });
  if (!user || user.routerKeys.length === 0) return null;
  const isFellow = rolesOf(user).includes("FELLOW");
  const backends = await readBackends();
  if (backends.state !== "ok") {
    // Without the router, our own record is the best there is.
    const rows = user.backendKeys.filter(({ fellow }) => fellow || isFellow);
    const owned = await db.backendOwner.findMany({ where: { backend: { in: rows.map(({ backend }) => backend) }, kind: "PARTNER" }, select: { backend: true } });
    const mine = rows.filter(({ backend }) => owned.some((one) => one.backend === backend));
    return mine[0] ? { since: dayOf(mine[0].addedAt), named: (await accountsThatSee(db, mine.map(({ backend }) => backend), userId, now)).size > 0 } : null;
  }
  const partners = new Set((await db.backendOwner.findMany({ where: { kind: "PARTNER" }, select: { backend: true } })).map(({ backend }) => backend));
  const seen = backends.backends.flatMap(({ id, account }) => (account?.partner && partners.has(id) ? user.routerKeys.filter(({ routerId }) => account.keys.includes(routerId)).map(({ routerId }) => ({ id, row: user.backendKeys.find((row) => row.backend === id && row.routerId === routerId) ?? null })) : []));
  if (!seen.some(({ row }) => row?.fellow || isFellow)) return null;
  const first = seen.flatMap(({ row }) => (row ? [row.addedAt] : [])).sort((a, b) => a.getTime() - b.getTime())[0];
  return { since: first ? dayOf(first) : null, named: (await accountsThatSee(db, seen.map(({ id }) => id), userId, now)).size > 0 };
}
