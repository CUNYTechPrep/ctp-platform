// Finds the people for the filters of the People page, and what each filter can be. Server only.
// filtersFor() says which filters someone gets, and the caller leaves out the rest before this.

import type { Prisma } from "../../generated/prisma/client";
import { backendName, maySeeBackend, ownerOf, type Backends } from "../ai/backends";
import type { CodeUse } from "../ai/code-use";
import { works } from "../ai/key-dates";
import { readOwners } from "../ai/owner-rows";
import type { Db } from "../auth/store";
import { goingOn } from "../going-on";
import { can, STAFF_ROLE_LABELS, STAFF_ROLE_PERMISSIONS, STAFF_ROLES, PERMISSIONS, EXTRA_PERMISSIONS, TRACK_LABELS, TRACKS, type Permission, type TrackName, type Who } from "../permissions";
import { hasRole, ROLE_LABELS, ROLES, type Role } from "../roles";
import { NOT_DECIDED, runningTerm, SEMESTER_NAME, semesterName } from "../semesters";
import { NONE, PICKED_PERMISSIONS, type FilterName, type PeopleFilters } from "./people-filters";
import { called } from "./people";
import { useSeenOf } from "./scope";

/** What the router says about keys. Both are left out for a filter that doesn't need them. */
export type RouterSays = { use?: CodeUse; backends?: Backends };
export type Looking = { who: Who; userId: string; now?: Date; router?: RouterSays };

/** The semesters whose tracks and teams count now. Both of a cohort when nobody can tell which one is running. */
async function semestersNow(db: Db, now: Date): Promise<string[]> {
  const cohorts = await db.cohort.findMany({ where: goingOn(now), select: { semesters: { select: { id: true, term: true, startsOn: true } } } });
  return cohorts.flatMap(({ semesters }) => {
    const running = runningTerm(semesters, now);
    return semesters.filter(({ term }) => running === null || term === running).map(({ id }) => id);
  });
}

const fellowIn = (more: Prisma.CohortMembershipWhereInput): Prisma.UserWhereInput => ({ cohortMemberships: { some: { role: "FELLOW", droppedAt: null, ...more } } });

/** The router's ids of the keys that are off or past their last day. Nobody has those anymore. */
const goneKeys = (use: CodeUse | undefined, now: Date) => (use?.state === "ok" ? [...use.keys, ...use.models].filter((key) => key.state !== "paused" && !works(key, now)).map(({ id }) => id) : []);

/** The backends this person may see, by the router's id. */
async function backendsSeen(db: Db, { who, userId, router }: Looking) {
  if (router?.backends?.state !== "ok") return [];
  const owners = await readOwners(db);
  const actor = { id: userId, admin: can(who, "router.accounts") };
  return router.backends.backends.filter((backend) => backend.account && maySeeBackend(actor, ownerOf(backend, owners)));
}

/** All filters together. Nothing is one that finds nobody, so a filter that can't be answered never shows everyone. */
export async function peopleWhere(db: Db, filters: PeopleFilters, looking: Looking): Promise<Prisma.UserWhereInput> {
  const { who, router, now = new Date() } = looking;
  const { q, role, track, team, cohort, section, staff, can: permission, key, backend } = filters;
  const all: Prisma.UserWhereInput[] = [];
  const nobody: Prisma.UserWhereInput = { id: { in: [] } };
  if (q) all.push(called(q));
  if (role) all.push(hasRole(role as Role));
  if (cohort) all.push({ cohortMemberships: { some: { cohortId: cohort, droppedAt: null } } });
  if (section) all.push({ sectionMemberships: { some: { sectionId: section } } });
  if (track || team === NONE) {
    const semesters = { in: await semestersNow(db, now) };
    if (track) all.push(fellowIn(track === NONE ? { cohort: goingOn(now), tracks: { none: { semesterId: semesters } } } : { tracks: { some: { semesterId: semesters, track: track as TrackName } } }));
    if (team === NONE) all.push(fellowIn({ cohort: goingOn(now) }), { teams: { none: { leftAt: null, team: { semesterId: semesters } } } });
  }
  if (team && team !== NONE) all.push({ teams: { some: { teamId: team, leftAt: null } } });
  if (staff) all.push(hasRole("STAFF"), { staffAccess: { staffRoles: { has: staff as (typeof STAFF_ROLES)[number] } } });
  if (permission) {
    const roles = STAFF_ROLES.filter((each) => STAFF_ROLE_PERMISSIONS[each].includes(permission as Permission));
    all.push(hasRole("STAFF"), { staffAccess: { OR: [{ staffRoles: { hasSome: roles } }, ...(EXTRA_PERMISSIONS.includes(permission as Permission) ? [{ extraPermissions: { has: permission } }] : [])] } });
  }
  const working = { routerId: { notIn: goneKeys(router?.use, now) } };
  if (key) {
    all.push({ routerKeys: key === "yes" ? { some: working } : { none: working } });
    // Only about the people whose keys they handle.
    if (!can(who, "use.everyone")) {
      const ids = (await db.user.findMany({ where: { AND: all, status: { not: "CLOSED" } }, select: { id: true } })).map(({ id }) => id);
      all.push({ id: { in: [...(await useSeenOf(db, who, ids, now))] } });
    }
  }
  if (backend) {
    const seen = await backendsSeen(db, looking);
    const keys = (backend === NONE ? (can(who, "router.accounts") ? seen : []) : seen.filter(({ id }) => id === backend)).flatMap(({ account }) => account?.keys ?? []);
    if (backend !== NONE) all.push({ routerKeys: { some: { AND: [working, { routerId: { in: keys } }] } } });
    // Without the router's word, everyone would seem to be on the usual ones.
    else all.push(seen.length > 0 && can(who, "router.accounts") ? { routerKeys: { some: { AND: [working, { routerId: { notIn: keys } }] } } } : nobody);
  }
  return { AND: all };
}

export type FilterChoice = { value: string; label: string; /** Choices with the same one go together in the list. */ group?: string };
export type FilterChoices = Partial<Record<FilterName, FilterChoice[]>>;

/** What can be picked for each filter of theirs. One with nothing to pick is left out. */
export async function filterChoices(db: Db, allowed: ReadonlySet<FilterName>, looking: Looking): Promise<FilterChoices> {
  const now = looking.now ?? new Date();
  const newest = [{ startsOn: { sort: "desc" as const, nulls: "last" as const } }, { createdAt: "desc" as const }];
  const [cohorts, sections, teams, backends] = await Promise.all([
    db.cohort.findMany({ orderBy: newest, select: { id: true, name: true } }),
    allowed.has("section") ? db.section.findMany({ where: { cohort: goingOn(now) }, orderBy: [{ name: "asc" }], select: { id: true, name: true, semester: { select: SEMESTER_NAME } } }) : [],
    allowed.has("team") ? db.team.findMany({ where: { cohort: goingOn(now) }, orderBy: [{ name: "asc" }], select: { id: true, name: true, semester: { select: SEMESTER_NAME } } }) : [],
    allowed.has("backend") ? backendsSeen(db, looking) : [],
  ]);
  // The semester is read a moment after the row, so one that was just deleted is missing.
  const inSemester = (rows: typeof sections): FilterChoice[] => rows.filter(({ semester }) => semester).map(({ id, name, semester }) => ({ value: id, label: name, group: semesterName(semester) })).sort((a, b) => b.group.localeCompare(a.group) || a.label.localeCompare(b.label));
  const choices: Record<FilterName, FilterChoice[]> = {
    role: ROLES.map((value) => ({ value, label: ROLE_LABELS[value] })),
    track: [...TRACKS.map((value) => ({ value, label: TRACK_LABELS[value] })), { value: NONE, label: NOT_DECIDED }],
    team: teams.length > 0 ? [{ value: NONE, label: "No team" }, ...inSemester(teams)] : [],
    cohort: cohorts.map(({ id, name }) => ({ value: id, label: name })),
    section: inSemester(sections),
    staff: STAFF_ROLES.map((value) => ({ value, label: STAFF_ROLE_LABELS[value] })),
    can: PICKED_PERMISSIONS.map((value) => ({ value, label: PERMISSIONS[value] })),
    key: [{ value: "yes", label: "Has a key" }, { value: "no", label: "No key" }],
    backend: [...backends.map((one) => ({ value: one.id, label: backendName(one) })), ...(backends.length > 0 && can(looking.who, "router.accounts") ? [{ value: NONE, label: "The usual ones" }] : [])],
  };
  return Object.fromEntries([...allowed].filter((name) => choices[name].length > 0).map((name) => [name, choices[name]]));
}
