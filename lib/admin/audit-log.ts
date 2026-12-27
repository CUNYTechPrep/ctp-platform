// Reads the audit log for staff's page. It returns only what the reader looks after
// (audit-scopes.ts), also when they search or follow an address. Nothing
// here writes, and there's no route that changes or deletes an entry.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { startOfDayInNewYork } from "../homework/weeks";
import { backendName } from "../ai/backends";
import { TRACK_LABELS, TRACKS, type Who } from "../permissions";
import { accountScope, COHORTS, cohortScope, reachOf, trackScope, type Reach } from "./audit-scopes";
import { AUDIT_KINDS, fieldsOf, isAsking, isAuditKind, isRefusal, textIn, textsIn, toAuditEntry, type AuditEntry, type AuditKind, type AuditNames, type AuditOutcome, type AuditRow } from "./audit-words";

export const AUDIT_PAGE_SIZE = 50;
/** More people than this for one search, and the page asks for more of the name. */
const MOST_PEOPLE = 50;
const MOST_INVITATIONS = 500;

/** As it is in the address. `person` is a part of a name, an email or a GitHub login, or the id of an account. */
export type AuditFilters = { person: string; kind: AuditKind | null; /** One of the areas the reader has, or empty. */ area: string; from: string; to: string; before: string };

/** The start of this day in New York, or null when there's no such day. */
function startOf(day: string, plus = 0): Date | null {
  const noon = new Date(`${day}T17:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || Number.isNaN(noon.getTime()) || noon.toISOString().slice(0, 10) !== day) return null;
  return startOfDayInNewYork(new Date(noon.getTime() + plus * 24 * 60 * 60 * 1000));
}

/** Where a page starts: the time and the id of the last entry on the one before. The time alone can be shared by many. */
const placeOf = ({ createdAt, id }: Pick<AuditRow, "createdAt" | "id">) => `${createdAt.getTime()}_${id}`;
function toPlace(before: string): { createdAt: Date; id: string } | null {
  const [, time, id] = /^(\d{1,14})_([\w-]{1,64})$/.exec(before) ?? [];
  return time && id ? { createdAt: new Date(Number(time)), id } : null;
}

/** Anything that isn't a filter is left out, so an address with a mistake in it still opens. */
export function toAuditFilters(params: Record<string, string | string[] | undefined>): AuditFilters {
  const text = (name: string) => ([params[name]].flat()[0] ?? "").trim();
  const kind = text("kind");
  return {
    person: text("person").slice(0, 80),
    kind: isAuditKind(kind) ? kind : null,
    area: text("area").slice(0, 80),
    from: startOf(text("from")) ? text("from") : "",
    to: startOf(text("to")) ? text("to") : "",
    before: toPlace(text("before")) ? text("before") : "",
  };
}

function kindWhere(kind: AuditKind): Prisma.AuditLogWhereInput {
  const starts = (prefixes: readonly string[]) => prefixes.map((startsWith) => ({ action: { startsWith } }));
  return kind === "other" ? { NOT: { OR: starts(Object.values(AUDIT_KINDS).flatMap((each) => each.starts)) } } : { OR: starts(AUDIT_KINDS[kind].starts) };
}

export type AuditArea = { value: string; label: string; group: "Fellows" | "Cohorts" | "Model backends" };
/** What the reader looks after, to filter by. Everything they can read is in one of these, except for an Admin. */
async function areasOf(db: Db, who: Who): Promise<AuditArea[]> {
  const reach = reachOf(who);
  const has = (scope: string) => reach.all || reach.scopes.includes(scope);
  const tracks = TRACKS.filter((track) => has(trackScope(track))).map((track): AuditArea => ({ value: trackScope(track), label: `${TRACK_LABELS[track]} fellows`, group: "Fellows" }));
  const cohorts = has(COHORTS) ? await db.cohort.findMany({ orderBy: [{ startsOn: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], select: { id: true, name: true } }) : [];
  const accounts = reach.all ? await accountsInLog(db) : [];
  return [
    ...tracks,
    ...(has(COHORTS) ? [{ value: COHORTS, label: "All cohorts", group: "Cohorts" as const }] : []),
    ...cohorts.map(({ id, name }): AuditArea => ({ value: cohortScope(id), label: name, group: "Cohorts" })),
    ...accounts.map((id): AuditArea => ({ value: accountScope(id), label: backendName({ id }), group: "Model backends" })),
  ];
}

/** The accounts that were changed, or that a key or an owner was put on. */
async function accountsInLog(db: Db): Promise<string[]> {
  const [changed, keys, owners] = await Promise.all([
    db.auditLog.findMany({ where: { targetType: "router_backend" }, distinct: ["targetId"], select: { targetId: true } }),
    db.backendKey.findMany({ distinct: ["backend"], select: { backend: true } }),
    db.backendOwner.findMany({ distinct: ["backend"], select: { backend: true } }),
  ]);
  return [...new Set([...changed.map(({ targetId }) => targetId), ...[...keys, ...owners].map(({ backend }) => backend)])].sort();
}

const within = (reach: Reach): Prisma.AuditLogWhereInput[] => (reach.all ? [] : [{ scopes: { hasSome: reach.scopes } }]);

/** Everything they did and everything that was done to them, also to their invitations and the keys that are theirs now. Null when too many people match. */
async function personWhere(db: Db, person: string, emails: boolean): Promise<{ where: Prisma.AuditLogWhereInput; one: string | null } | null> {
  const select = { id: true, name: true, email: true, githubLogin: true, routerKeys: { select: { routerId: true } } } as const;
  const exact = await db.user.findUnique({ where: { id: person }, select });
  const like = { contains: person, mode: "insensitive" as const };
  const people = exact ? [exact] : await db.user.findMany({ where: { OR: [{ name: like }, { githubLogin: like }, ...(emails ? [{ email: like }] : [])] }, take: MOST_PEOPLE + 1, select });
  if (people.length > MOST_PEOPLE) return null;
  const ids = people.map(({ id }) => id);
  const logins = people.flatMap(({ githubLogin }) => githubLogin ?? []);
  const invitations = await db.invitation.findMany({
    where: { OR: [{ acceptedById: { in: ids } }, { email: { in: people.map(({ email }) => email) } }, { githubLogin: { in: logins } }, ...(exact ? [] : [{ githubLogin: like }, ...(emails ? [{ email: like }] : [])])] },
    take: MOST_INVITATIONS + 1,
    select: { id: true },
  });
  if (invitations.length > MOST_INVITATIONS) return null;
  const to = (targetType: string, targetIds: string[]) => (targetIds.length > 0 ? [{ targetType, targetId: { in: targetIds } }] : []);
  return {
    one: exact ? exact.name.trim() || exact.email : null,
    where: {
      OR: [
        { actorId: { in: ids } },
        // Being made the owner of a backend, or not being it anymore. It's about the backend, so they aren't its target.
        ...ids.flatMap((id) => ["fromUsers", "toUsers"].map((side) => ({ action: { startsWith: "router_backend.owner_change" }, metadata: { path: [side], array_contains: [id] } }))),
        // The text itself, because the id of an account that's gone is still in its entries.
        ...to("user", [...ids, person]),
        ...to("invitation", invitations.map(({ id }) => id)),
        ...to("github_login", [...logins, person.toLowerCase()]),
        ...to("router_key", people.flatMap(({ routerKeys }) => routerKeys.map(({ routerId }) => routerId))),
      ],
    },
  };
}

export type AuditPage = { entries: AuditEntry[]; /** Where the next page starts, or null on the last one. */ older: string | null; tooMany: boolean; /** The name, when the filter is one account by its id. */ one: string | null; areas: AuditArea[]; /** The one that's picked. */ area: string; /** An Admin, who can read everything and search by email. */ all: boolean };

/** One page of the log, newest first. */
export async function loadAuditLog(db: Db, who: Who, { person, kind, area: asked, from, to, before }: AuditFilters): Promise<AuditPage> {
  const reach = reachOf(who);
  const areas = await areasOf(db, who);
  // One that isn't theirs is left out, like any other filter that doesn't exist.
  const area = areas.some(({ value }) => value === asked) ? asked : "";
  const about = { areas, area, all: reach.all };
  const of = person ? await personWhere(db, person, reach.all) : null;
  if (person && !of) return { entries: [], older: null, tooMany: true, one: null, ...about };
  const [since, until, place] = [startOf(from), startOf(to, 1), toPlace(before)];
  const rows: AuditRow[] = await db.auditLog.findMany({
    where: {
      AND: [
        ...within(reach),
        ...(area ? [{ scopes: { has: area } }] : []),
        ...(of ? [of.where] : []),
        ...(kind ? [kindWhere(kind)] : []),
        ...(since ? [{ createdAt: { gte: since } }] : []),
        ...(until ? [{ createdAt: { lt: until } }] : []),
        // The first of these is in the second, and lets the index start there.
        ...(place ? [{ createdAt: { lte: place.createdAt } }, { OR: [{ createdAt: { lt: place.createdAt } }, { id: { lt: place.id } }] }] : []),
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: AUDIT_PAGE_SIZE + 1,
    select: { id: true, actorId: true, action: true, targetType: true, targetId: true, metadata: true, note: true, createdAt: true },
  });
  const shown = rows.slice(0, AUDIT_PAGE_SIZE);
  const names = await loadNames(db, shown);
  return { entries: shown.map((row) => toAuditEntry(row, names)), older: rows.length > AUDIT_PAGE_SIZE ? placeOf(shown.at(-1)!) : null, tooMany: false, one: reach.all || shown.length > 0 ? (of?.one ?? null) : null, ...about };
}

/** The names behind the ids of one page, as they are now. */
async function loadNames(db: Db, rows: AuditRow[]): Promise<AuditNames> {
  const targets = (type: string) => rows.filter(({ targetType }) => targetType === type).map(({ targetId }) => targetId);
  const all = rows.map(({ metadata }) => fieldsOf(metadata));
  const inFields = (one: string, many?: string) => all.flatMap((fields) => [...(textIn(fields, one) ? [textIn(fields, one)!] : []), ...(many ? textsIn(fields, many) : [])]);
  const owners = all.flatMap((fields) => [...textsIn(fields, "fromUsers"), ...textsIn(fields, "toUsers")]);
  const among = (ids: string[]) => ({ id: { in: [...new Set(ids)] } });
  const nameOnly = { id: true, name: true } as const;
  const [people, invitations, items, sections, cohorts, organizations, keys, outcomes, asked] = await Promise.all([
    db.user.findMany({ where: among([...rows.flatMap(({ actorId }) => actorId ?? []), ...targets("user"), ...owners]), select: { id: true, name: true, email: true } }),
    db.invitation.findMany({ where: among(targets("invitation")), select: { id: true, email: true, githubLogin: true } }),
    db.homeworkItem.findMany({ where: among([...targets("homework_item"), ...inFields("itemId")]), select: { id: true, week: true, slug: true, versions: { orderBy: { number: "desc" }, take: 1, select: { title: true } } } }),
    db.section.findMany({ where: among([...targets("section"), ...inFields("sectionId", "sections")]), select: { ...nameOnly, cohort: { select: { name: true } } } }),
    db.cohort.findMany({ where: among([...targets("cohort"), ...inFields("cohortId", "cohorts")]), select: nameOnly }),
    db.organization.findMany({ where: among(inFields("organizationId", "organizations")), select: nameOnly }),
    db.routerKey.findMany({ where: { routerId: { in: targets("router_key") } }, select: { routerId: true, user: { select: { name: true, email: true } }, team: { select: { name: true } } } }),
    loadOutcomes(db, rows.filter(({ action }) => isAsking(action))),
    db.auditLog.findMany({ where: among(inFields("asked")), select: { id: true, createdAt: true } }),
  ]);
  const called = ({ name, email }: { name: string; email: string }) => name.trim() || email;
  return {
    people: new Map(people.map((user) => [user.id, called(user)])),
    invitations: new Map(invitations.map(({ id, email, githubLogin }) => [id, email ?? githubLogin ?? "someone"])),
    items: new Map(items.map(({ id, week, slug, versions }) => [id, `${versions[0]?.title ?? slug} (week ${week})`])),
    sections: new Map(sections.map(({ id, name, cohort }) => [id, `${name} (${cohort.name})`])),
    cohorts: new Map(cohorts.map(({ id, name }) => [id, name])),
    organizations: new Map(organizations.map(({ id, name }) => [id, name])),
    keys: new Map(keys.flatMap(({ routerId, user, team }) => (team ? [[routerId, `The team ${team.name}`] as const] : user ? [[routerId, called(user)] as const] : []))),
    outcomes,
    asked: new Map(asked.map(({ id, createdAt }) => [id, createdAt])),
  };
}

/** What came of what was asked. The second entry is about the same thing and has the id of the first, and it can be on another page. */
async function loadOutcomes(db: Db, asked: AuditRow[]): Promise<Map<string, AuditOutcome>> {
  if (asked.length === 0) return new Map();
  // By what they're about first, because that has an index and the fields don't.
  const later = await db.auditLog.findMany({
    where: { AND: [{ OR: asked.map(({ targetType, targetId }) => ({ targetType, targetId })) }, { OR: asked.map(({ id }) => ({ metadata: { path: ["asked"], equals: id } })) }] },
    select: { action: true, metadata: true },
  });
  return new Map(later.map(({ action, metadata }) => [textIn(fieldsOf(metadata), "asked")!, isRefusal(action) ? "refused" : "happened"]));
}
