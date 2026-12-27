// What the People page shows, as it's written in the address. Pure. people-search.ts finds the people.

import { z } from "zod";

import { ADMIN_ONLY, can, EXTRA_PERMISSIONS, PERMISSIONS, STAFF_ROLES, TRACKS, type Permission, type Who } from "../permissions";
import { ROLES } from "../roles";
import { canAny, COHORT_PEOPLE, KEY_PERMISSIONS } from "./scope";

/** For a track, a team or a backend: the ones without it. */
export const NONE = "none";
/** The permissions that not everyone on staff has. */
export const PICKED_PERMISSIONS: readonly Permission[] = (Object.keys(PERMISSIONS) as Permission[]).filter((permission) => EXTRA_PERMISSIONS.includes(permission) || ADMIN_ONLY.includes(permission));

const id = z.string().min(1).max(64);
/** Every filter by its name in the address. One that's left out shows everyone. */
export const FILTERS = {
  role: z.enum(ROLES),
  track: z.enum([...TRACKS, NONE]),
  team: id,
  cohort: id,
  section: id,
  staff: z.enum(STAFF_ROLES),
  can: z.string().refine((value): value is Permission => PICKED_PERMISSIONS.includes(value as Permission)),
  key: z.enum(["yes", "no"]),
  backend: id,
} as const;
export type FilterName = keyof typeof FILTERS;
export const FILTER_NAMES = Object.keys(FILTERS) as FilterName[];
export type PeopleFilters = { q: string } & { [Name in FilterName]?: string };
export const NO_FILTERS: PeopleFilters = { q: "" };

/** Which filters someone on staff gets. The rest would tell them what they can't see elsewhere. */
export function filtersFor(who: Who, ownsBackend: boolean): ReadonlySet<FilterName> {
  const cohorts = canAny(who, COHORT_PEOPLE);
  return new Set<FilterName>([
    "role", "cohort", "staff", "can",
    ...(cohorts ? (["track", "team", "section"] as const) : []),
    ...(can(who, "tokens.view") && canAny(who, KEY_PERMISSIONS) ? (["key"] as const) : []),
    ...(can(who, "router.accounts") || ownsBackend ? (["backend"] as const) : []),
  ]);
}

type SearchParams = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const tidyQ = (value: string) => value.trim().slice(0, 80);

/** Leaves out what isn't a filter of theirs, and what makes no sense. */
export function readPeopleFilters(params: SearchParams, allowed: ReadonlySet<FilterName>): PeopleFilters {
  return { q: tidyQ(first(params.q)), ...Object.fromEntries(FILTER_NAMES.flatMap((name) => { const { success, data } = FILTERS[name].safeParse(first(params[name])); return success && allowed.has(name) ? [[name, data]] : []; })) };
}

export function peopleHref(filters: PeopleFilters, page = 1, closed = false): string {
  const params = new URLSearchParams({ ...(closed ? { show: "closed" } : {}), ...(filters.q ? { q: filters.q } : {}), ...Object.fromEntries(FILTER_NAMES.flatMap((name) => (filters[name] ? [[name, filters[name]]] : []))), ...(page > 1 ? { page: String(page) } : {}) });
  return params.size > 0 ? `/admin/people?${params}` : "/admin/people";
}
export const isFiltered = (filters: PeopleFilters) => FILTER_NAMES.some((name) => filters[name]);
