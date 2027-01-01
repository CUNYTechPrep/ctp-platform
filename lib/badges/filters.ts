// What the list of fellows shows, as it's written in the address. A fellow's page keeps it, so "Next" goes on in the same list. Pure.

import { ROLE_BADGES, type RoleBadgeKind } from "./badges";

/** `section` is a section's id. `missing` leaves only the fellows who miss a weekly entry, and `ready` the ones to look at for a level (ready.ts). Never both. `shown` leaves only the ready ones whose accepted evidence has the next level in all four parts (toward.ts). */
export type BadgeFilters = { q: string; section: string; missing: boolean; ready: boolean; shown: boolean; /** Only the ones worth a check-in (check-in.ts). It's only for whoever teaches them. */ check: boolean; /** Only the ones on the ladder whose newest note has no North Star. */ noStar: boolean; /** Only the ones who met what a role badge asks for, and nobody decided about it yet. */ role: "" | "ANY" | RoleBadgeKind };
export const NO_FILTERS: BadgeFilters = { q: "", section: "", missing: false, ready: false, shown: false, check: false, noStar: false, role: "" };

export type SearchParams = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function readFilters(params: SearchParams): BadgeFilters & { page: number } {
  const shown = first(params.ready) === "2";
  const ready = shown || first(params.ready) === "1";
  const check = !ready && first(params.check) === "1";
  const noStar = !ready && !check && first(params.star) === "0";
  const asked = first(params.role).toUpperCase();
  const role = ready || check || noStar ? "" : asked === "ANY" ? asked : (ROLE_BADGES.find((one) => one === asked) ?? "");
  const page = Number.parseInt(first(params.page), 10);
  return { q: first(params.q).trim().slice(0, 80), section: first(params.section).slice(0, 64), missing: !ready && !check && !noStar && !role && first(params.missing) === "1", ready, shown, check, noStar, role, page: page >= 1 && page <= 10_000 ? page : 1 };
}

const search = ({ q, section, missing, ready, shown, check, noStar, role }: BadgeFilters, more: Record<string, string> = {}) => {
  const params = new URLSearchParams({ ...(q && { q }), ...(section && { section }), ...(missing && { missing: "1" }), ...(ready && { ready: shown ? "2" : "1" }), ...(check && { check: "1" }), ...(noStar && { star: "0" }), ...(role && { role: role.toLowerCase() }), ...more });
  return params.size > 0 ? `?${params}` : "";
};
/** Everyone has an address of its own, because without anything the list opens on who's ready to review. With `byItself` it does that again. */
export const fellowsHref = (filters: BadgeFilters, page = 1, byItself = false) =>
  `/fellows${search(byItself ? { ...NO_FILTERS, section: filters.section } : filters, { ...(page > 1 && { page: String(page) }), ...(!byItself && search({ ...filters, section: "" }) === "" && { show: "all" }) })}`;
/** Whether the address asks for nothing but a section or a page. */
export const isPlain = (params: SearchParams) => Object.keys(params).every((name) => name === "section" || name === "page");
/** Where an address from before goes, with everything that was in it. */
export const oldAddress = (to: string, params: SearchParams) => {
  const kept = new URLSearchParams(Object.keys(params).flatMap((name) => (first(params[name]) ? [[name, first(params[name])]] : [])));
  return kept.size > 0 ? `${to}?${kept}` : to;
};

/** How a fellow's entries are put together: all of one part, or all of one week. */
export type EntryOrder = "part" | "week";
export const readOrder = (params: SearchParams): EntryOrder => (first(params.by) === "part" ? "part" : "week");
export const fellowHref = (userId: string, filters: BadgeFilters, by: EntryOrder) => `/fellows/${encodeURIComponent(userId)}${search(filters, by === "part" ? { by } : {})}`;
