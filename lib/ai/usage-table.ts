// The table on the Usage page: which rows count, how they're grouped, and in which order.
// All of it is in the address, so a view can be kept or sent to someone.

import { holderName, isTeam, keyOwnerName, type KeyHolder } from "./key-owner";
import type { RouterUsageRow } from "./router-usage";
import { sumUsed, toPeriod, total, type Period, type Used } from "./tokens";

export const USAGE_GROUPS = { model: "Model", person: "Person or team", key: "Key" } as const;
export type UsageGroup = keyof typeof USAGE_GROUPS;
export const USAGE_COLUMNS = ["name", "tokens", "in", "cached", "stored", "out", "requests"] as const;
export type UsageColumn = (typeof USAGE_COLUMNS)[number];
/** An empty text is everything. */
export type UsageFilters = { days: Period; by: UsageGroup; model: string; person: string; key: string; sort: UsageColumn; order: "asc" | "desc" };

/** The owner of a key that isn't linked to anyone. */
export const NOBODY = { id: "none", name: "Not linked to anyone" } as const;
const FIRST = { by: "model", model: "", person: "", key: "", sort: "tokens" } as const;
/** What a table is for once one of its lines is picked: a model or a person opens by key, and a key by model. */
const OPENS = { model: "key", person: "key", key: "model" } as const satisfies Record<UsageGroup, UsageGroup>;
/** Names go from A, and amounts from the biggest. */
const orderOf = (sort: UsageColumn) => (sort === "name" ? "asc" : "desc");

export function toUsageFilters(params: Record<string, string | string[] | undefined>): UsageFilters {
  const one = (name: string) => {
    const value = params[name];
    return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 100) ?? "";
  };
  const picked = { model: one("model"), person: one("person"), key: one("key") };
  const by = (Object.keys(USAGE_GROUPS) as UsageGroup[]).find((group) => group === one("by")) ?? FIRST.by;
  const sort = USAGE_COLUMNS.find((column) => column === one("sort")) ?? FIRST.sort;
  return {
    days: toPeriod(one("days")),
    // A table for each model with one model picked would be a single line, so it's what's inside that line.
    by: picked[by] && !picked[OPENS[by]] ? OPENS[by] : by,
    ...picked,
    sort,
    order: (["asc", "desc"] as const).find((order) => order === one("order")) ?? orderOf(sort),
  };
}

export function usageHref(filters: UsageFilters): string {
  const { days, sort, order, ...rest } = filters;
  const params = new URLSearchParams({ days: String(days) });
  for (const name of ["by", "model", "person", "key"] as const) if (rest[name] !== FIRST[name]) params.set(name, rest[name]);
  if (sort !== FIRST.sort || order !== orderOf(sort)) params.set("sort", sort);
  if (order !== orderOf(sort)) params.set("order", order);
  return `/admin/tokens/usage?${params}`;
}

/** What's in one line. A picked key belongs to one line already, and a key's line has every model it used. */
export const lineHref = (filters: UsageFilters, id: string) => usageHref({ ...filters, key: "", ...(filters.by === "key" && { model: "" }), [filters.by]: id, by: OPENS[filters.by] });
/** Another table for the same filters, with every line it has. */
export const groupHref = (filters: UsageFilters, by: UsageGroup) => usageHref({ ...filters, [by]: "", by });
/** The table that a view was opened from. */
export function openedFrom(filters: UsageFilters): UsageGroup | null {
  return (["key", "model", "person"] as const).find((group) => filters[group]) ?? null;
}

/** The same column again turns the order around. */
export const sortHref = (filters: UsageFilters, sort: UsageColumn) => usageHref({ ...filters, sort, order: filters.sort !== sort ? orderOf(sort) : filters.order === "asc" ? "desc" : "asc" });

type Choice = { value: string; text: string };
export type UsageTable = { /** What was used in these days, so only what can give a row. */ choices: { models: Choice[]; people: Choice[]; keys: Choice[] }; lines: { key: string; name: string; more?: string; used: Used }[]; all: Used };

const AMOUNTS: Record<Exclude<UsageColumn, "name">, (used: Used) => number | null> = {
  tokens: total,
  in: ({ tokensIn }) => tokensIn,
  cached: ({ tokensCached }) => tokensCached,
  stored: ({ tokensStored }) => tokensStored,
  out: ({ tokensOut }) => tokensOut,
  requests: ({ requests }) => requests,
};

export function usageTable(rows: readonly RouterUsageRow[], people: readonly KeyHolder[], filters: UsageFilters): UsageTable {
  const holders = new Map(people.flatMap((person) => person.keys.map((key) => [key, { id: person.id, name: holderName(person), ofKey: keyOwnerName(person, key), more: isTeam(person) ? person.handle : undefined }] as const)));
  const known = rows.map((row) => ({ ...row, who: holders.get(row.keyId) ?? { ...NOBODY, ofKey: NOBODY.name, more: undefined } }));
  // Two keys can have the same name in the router. Then the id tells them apart.
  const ids = new Map<string, Set<string>>();
  for (const { keyId, keyName } of rows) ids.set(keyName, (ids.get(keyName) ?? new Set()).add(keyId));
  const nameOf = ({ keyId, keyName }: RouterUsageRow) => (ids.get(keyName)!.size > 1 ? `${keyName} (${keyId})` : keyName);
  const choices = (pick: (row: (typeof known)[number]) => Choice) =>
    [...new Map(known.map((row) => [pick(row).value, pick(row)])).values()].sort((a, b) => Number(a.value === NOBODY.id) - Number(b.value === NOBODY.id) || a.text.localeCompare(b.text) || a.value.localeCompare(b.value));

  const shown = known.filter(({ model, keyId, who }) => (!filters.model || model === filters.model) && (!filters.key || keyId === filters.key) && (!filters.person || who.id === filters.person));
  const groups = new Map<string, { key: string; name: string; more?: string; all: Used[] }>();
  for (const row of shown) {
    const { model, keyId, who, used } = row;
    const line = filters.by === "model" ? { key: model, name: model } : filters.by === "person" ? { key: who.id, name: who.name, more: who.more } : { key: keyId, name: nameOf(row), more: who.ofKey };
    const group = groups.get(line.key) ?? { ...line, all: [] };
    group.all.push(used);
    groups.set(line.key, group);
  }

  const turn = filters.order === "asc" ? 1 : -1;
  const lines = [...groups.values()].map(({ all, ...line }) => ({ ...line, used: sumUsed(all) })).sort((a, b) => {
    const names = a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
    if (filters.sort === "name") return turn * names;
    const [mine, other] = [AMOUNTS[filters.sort](a.used), AMOUNTS[filters.sort](b.used)];
    // Not reported isn't an amount, so it's last both ways.
    if (mine === null || other === null) return Number(mine === null) - Number(other === null) || names;
    return turn * (mine - other) || names;
  });
  return {
    choices: { models: choices(({ model }) => ({ value: model, text: model })), people: choices(({ who }) => ({ value: who.id, text: [who.name, who.more].filter(Boolean).join(", ") })), keys: choices((row) => ({ value: row.keyId, text: nameOf(row) })) },
    lines,
    all: sumUsed(shown.map(({ used }) => used)),
  };
}
