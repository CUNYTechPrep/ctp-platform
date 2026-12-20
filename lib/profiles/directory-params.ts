// Reads the directory's search parameters (?q=&role=&cohort=&page=). Anything
// unexpected is dropped, never an error: the page shows the unfiltered list.
// Pure, unit tested.

import { isRole, ROLES, type Role } from "../roles";

export type DirectoryParams = { q: string; role?: Role; cohort?: string; page: number };

export const DIRECTORY_QUERY_MAX = 80;

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export function parseDirectoryParams(raw: Record<string, string | string[] | undefined>): DirectoryParams {
  const q = first(raw.q).trim().slice(0, DIRECTORY_QUERY_MAX);
  const roleValue = first(raw.role);
  const role = isRole(roleValue) && (ROLES as readonly string[]).includes(roleValue) ? roleValue : undefined;
  const cohortValue = first(raw.cohort).trim();
  const cohort = /^[a-z0-9-]{1,64}$/.test(cohortValue) ? cohortValue : undefined;
  // The whole value must be digits: parseInt alone would read "2.5" as 2 and "3junk" as 3.
  const pageValue = first(raw.page).trim();
  const pageNumber = /^\d{1,6}$/.test(pageValue) ? Number(pageValue) : Number.NaN;
  const page = pageNumber >= 1 && pageNumber <= 10_000 ? pageNumber : 1;
  return { q, role, cohort, page };
}

/** The query string for a page of the directory, keeping the filters. Page 1 has no page parameter. */
export function directoryHref(params: DirectoryParams, page: number): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.role) search.set("role", params.role);
  if (params.cohort) search.set("cohort", params.cohort);
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `/directory?${query}` : "/directory";
}
