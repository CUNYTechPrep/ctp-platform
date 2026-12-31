// What an EPL partner sees of the account they own, and what a fellow is told about it.
//
// A partner gets the account's limits, what everyone on it used together (lib/ai/account-usage.ts) and the names of
// the fellows and teams of their own cohorts who use it (lib/cohorts/partners.ts). Never an email, a key's id or name, how much one person
// spent or could spend, or who on staff did something. From the audit log they get only what lib/ai/account-changes.ts
// picks. All the rest is left out here, before anything goes to a page.
// Server only.

import type { Db } from "../auth/store";
import { accountsThatSee, cohortsOfPartner, fellowsOfPartner, teamsInCohortsOf } from "../cohorts/partners";
import { NO_NAME } from "../profiles/name";
import { rolesOf } from "../roles";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { loadMonths, loadThisMonth, type FinishedMonth, type MonthSoFar } from "./account-usage";
import { loadAccountChanges, type AccountChange, type ChangeAt, type ChangeKind } from "./account-changes";
import { ownersToTell } from "./backend-keys";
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
/** An account this month: its limits, and what everyone on it used together. */
export type PartnerMonth = {
  used: MonthSoFar;
  /** They became the owner during this month, so `used` also has what was used before that. */
  newThisMonth: boolean;
  ctpLimit: number | null;
  ownLimit: number | null;
  holds: number | null;
  /** All keys together could use more than the limit. How much more is for staff. */
  tooLow: boolean;
};
/** What each of the pages about an account has. */
export type PartnerParts = {
  /** Where they change their own limit. Nobody's name is in it. */
  limit: PartnerMonth;
  dashboard: PartnerMonth & {
    /** The cohorts they work with now. */
    cohorts: string[];
    /** Only the fellows of those cohorts. */
    fellows: PartnerFellow[];
    /** The teams of those cohorts with a key of their own on it. */
    teams: PartnerTeamKey[];
    /** Everyone else: a TA, a fellow or a team of another cohort, and keys that aren't linked to anyone. */
    others: number;
  };
  history: {
    /** The months that are over. Null when they aren't available. */
    months: FinishedMonth[] | null;
    /** The newest first. */
    changes: AccountChange[];
    /** The kind of changes that's picked, or null for all. */
    picked: ChangeKind | null;
  };
};
export type PartnerPart = keyof PartnerParts;
export type PartnerPage<Part extends PartnerPart> =
  /** Staff haven't made them an owner. */
  | { state: "none" }
  | { state: "unavailable" }
  /** The address has an account that isn't theirs, or doesn't exist. They look the same. */
  | { state: "not-theirs" }
  | { state: "ok"; /** Its id is the router's, for the address. */ account: { id: string; name: string } & PartnerParts[Part]; /** All of theirs, to pick from. */ accounts: { id: string; name: string }[] };

const person = { select: { id: true, name: true, status: true, role: true, extraRoles: true } } as const;
const team = { select: { id: true, name: true, semester: { select: SEMESTER_NAME } } } as const;
const nameOf = (user: { name: string; status: string } | null) => (!user || user.status === "CLOSED" ? GONE : user.name.trim() || NO_NAME);

/** When each key stopped or stops for good, as far as the router says. */
function ends(use: CodeUse, now: Date): { off: ReadonlySet<string>; expired: ReadonlyMap<string, Date> } {
  const all = use.state === "ok" ? [...use.keys, ...use.models] : [];
  return { off: new Set(all.filter(({ state }) => state === "off").map(({ id }) => id)), expired: new Map(all.flatMap(({ id, expires }) => (expires && new Date(expires) <= now ? [[id, new Date(expires)] as const] : []))) };
}

type Sources = { /** With the token for the accounts. */ router: Router | null; /** With the token for the usage reports. */ usage: Router | null; /** Asked only by the parts that need the keys. */ use: () => Promise<CodeUse>; now: Date; fetcher?: typeof fetch };
/** `since` is when the reader became an owner. What was over by then isn't for them. */
type About = { backend: Backend; since: Date; partnerId: string; /** The picked kind of changes. */ kind: ChangeKind | null } & Omit<Sources, "router">;

const loadMonth = async ({ backend: { id, limit: ctpLimit, ownerLimit: ownLimit, holds, over }, since, usage, now, fetcher }: About): Promise<PartnerMonth> => ({
  used: await loadThisMonth(usage, { backend: id, now }, fetcher),
  newThisMonth: since.getTime() > Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  ctpLimit,
  ownLimit,
  holds,
  tooLow: over > 0,
});

const PARTS: { [Part in PartnerPart]: (db: Db, about: About) => Promise<PartnerParts[Part]> } = {
  dashboard: async (db, about) => {
    const [month, who] = await Promise.all([loadMonth(about), loadFellows(db, about)]);
    return { ...month, ...who };
  },
  limit: (_db, about) => loadMonth(about),
  history: async (db, about) => {
    const { backend, partnerId: userId, since, kind, usage, now, fetcher } = about;
    const [months, history, settings] = await Promise.all([loadMonths(usage, { backend: backend.id, since, now }, fetcher), loadHistory(db, about), loadAccountChanges(db, backend.id, { userId, since })]);
    const changes = [...history, ...settings].filter((change) => kind === null || change.kind === kind).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, MOST_HISTORY).map(({ at, kind, text }) => ({ day: dayOf(at), kind, text }));
    return { months, changes, picked: kind };
  },
};

/** One of the pages about an account, for the partner who owns it, with only what that page shows. */
export async function loadPartnerPage<Part extends PartnerPart>(db: Db, { userId, part, account: picked, changes: kind = null }: { userId: string; part: Part; /** From the address. */ account?: string; changes?: ChangeKind | null }, { router, ...sources }: Sources): Promise<PartnerPage<Part>> {
  const owned = await ownedBy(db, router, userId, sources.fetcher);
  if (owned.state !== "ok") return { state: picked && !owned.ids.includes(picked) ? "not-theirs" : "unavailable" };
  const mine = owned.backends;
  const backend = picked ? mine.find(({ id }) => id === picked) : mine[0];
  const since = backend && owned.since.get(backend.id);
  if (!backend || !since) return { state: picked ? "not-theirs" : "none" };
  const shown = await PARTS[part](db, { ...sources, backend, since, partnerId: userId, kind });
  return { state: "ok", account: { id: backend.id, name: backendName(backend), ...shown }, accounts: mine.map((one) => ({ id: one.id, name: backendName(one) })) };
}

async function loadFellows(db: Db, { backend, partnerId, use, now }: About): Promise<Pick<PartnerParts["dashboard"], "cohorts" | "fellows" | "teams" | "others">> {
  const { off, expired } = ends(await use(), now);
  const keys = (backend.account?.keys ?? []).filter((key) => !off.has(key) && !expired.has(key));
  const [cohorts, holders, open] = await Promise.all([
    cohortsOfPartner(db, partnerId, now),
    db.routerKey.findMany({ where: { routerId: { in: keys } }, select: { routerId: true, user: person, team } }),
    db.backendKey.findMany({ where: { backend: backend.id, routerId: { in: keys }, removedAt: null }, select: { routerId: true, userId: true, teamId: true, fellow: true, addedAt: true } }),
  ]);
  const [theirs, theirTeams] = await inTheirCohorts(db, partnerId, holders, now);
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
  const byName = (a: PartnerFellow, b: PartnerFellow) => a.name.localeCompare(b.name);
  return { cohorts, fellows: [...fellows.values()].sort(byName), teams: [...teams.values()].sort(byName), others: others.size };
}

/** The fellows and the teams of their cohorts, among whoever has these keys. */
const inTheirCohorts = (db: Db, partnerId: string, rows: { user: { id: string } | null; team: { id: string } | null }[], now: Date) =>
  Promise.all([
    fellowsOfPartner(db, partnerId, rows.flatMap(({ user }) => user?.id ?? []), now),
    teamsInCohortsOf(db, partnerId, rows.flatMap(({ team }) => team?.id ?? []), now),
  ]);

/** Whose keys were put on the account and taken off it. */
async function loadHistory(db: Db, { backend, since, partnerId, use, now }: About): Promise<ChangeAt[]> {
  const { expired } = ends(await use(), now);
  const rows = await db.backendKey.findMany({ where: { backend: backend.id, AND: [{ OR: [{ fellow: true }, { teamId: { not: null } }] }, { OR: [{ removedAt: null }, { removedAt: { gte: since } }] }] }, orderBy: [{ addedAt: "desc" }, { id: "desc" }], take: MOST_HISTORY, select: { routerId: true, addedAt: true, removedAt: true, user: person, team } });
  const [theirs, theirTeams] = await inTheirCohorts(db, partnerId, rows, now);
  return rows
    // Someone whose account is gone has no name here anymore, and no cohort to ask about.
    .filter(({ user, team }) => (team ? theirTeams.has(team.id) : !user || user.status === "CLOSED" || theirs.has(user.id)))
    .flatMap(({ routerId, addedAt, removedAt, user, team }) => {
      const name = team ? `the team ${team.name}` : nameOf(user);
      const until = removedAt ?? expired.get(routerId);
      return [{ at: addedAt, name, added: true }, ...(until ? [{ at: until, name, added: false }] : [])];
    })
    .filter(({ at }) => at >= since)
    .map(({ at, name, added }): ChangeAt => ({ at, kind: "fellows", text: `CTP ${added ? "added" : "removed"} ${name}` }));
}

/** For someone's own dashboard: who else than CTP or they themselves owns a backend that one of their keys uses. */
export type BackendNotices = { /** From when on, and whether a partner can see their name. That's the same rule as the list that the partner gets. */ partner: { since: string | null; named: boolean } | null; staff: boolean; other: boolean };
export async function loadBackendNotices(db: Db, userId: string, readBackends: () => Promise<Backends>, now = new Date()): Promise<BackendNotices> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { routerKeys: { select: { routerId: true } }, backendKeys: { where: { removedAt: null }, orderBy: { addedAt: "asc" }, select: { backend: true, routerId: true, addedAt: true } } } });
  if (!user || user.routerKeys.length === 0) return { partner: null, staff: false, other: false };
  const keys = user.routerKeys.map(({ routerId }) => routerId);
  // One that's off for good doesn't use a backend anymore, also when the router still lists it there.
  const off = await db.auditLog.findMany({ where: { action: "router_key.turned_off", targetType: "router_key", targetId: { in: keys } }, select: { targetId: true } });
  const told = [...(await ownersToTell(db, userId, keys.filter((key) => !off.some(({ targetId }) => targetId === key)), readBackends))];
  const partners = told.filter(([, { owner: kind }]) => kind === "PARTNER");
  const first = user.backendKeys.find((row) => partners.some(([routerId, { backend }]) => row.routerId === routerId && row.backend === backend));
  return {
    partner: partners.length > 0 ? { since: first ? dayOf(first.addedAt) : null, named: (await accountsThatSee(db, partners.map(([, { backend }]) => backend), userId, now)).size > 0 } : null,
    staff: told.some(([, { owner: kind }]) => kind === "STAFF"),
    other: told.some(([, { owner: kind }]) => kind === "OTHER"),
  };
}
