// What a feature gives the platform dashboard (docs/platform-dashboard.md). One file in dashboards/ is one feature.

import type { ReactNode } from "react";

import type { Day, Part } from "@/components/ctp/stacked-days";
import type { Speed } from "@/lib/observability/read-counts";
import type { LogSearch } from "./cloudflare-logs";
import type { Read } from "./read";

/** What a card shows. The dashboard draws it, so every card looks the same. */
export type Shown =
  | { kind: "number"; value: string; note?: string }
  | { kind: "days"; parts: Part[]; days: Day[] }
  | { kind: "speeds"; /** Over the names: "Page" or "Change". */ of: string; rows: { name: string; /** P95. */ slow: string; /** P50. */ middle: string; log?: LogSearch }[]; empty: string }
  | { kind: "list"; rows: { name: string; value: string; note?: string; /** Makes the name a link to Cloudflare's logs. */ log?: LogSearch }[]; /** What it says without any rows. */ empty: string };

export type Card = { title: string; /** One line on what's counted. */ about?: string; load: (read: Read) => Promise<Shown> };

export type Feature = {
  /** Over its cards, and in the menu when it has a view. */
  name: string;
  /** On the general page, under the name. */
  cards?: Card[];
  /** A page of its own, at /platform/<name of the file>. Read everything in it, and give components what they show. */
  view?: (read: Read) => Promise<ReactNode>;
};

export const defineFeature = (feature: Feature): Feature => feature;

const PARTS = 6;
const REST = "Everything else";
/** Rounded, with commas. */
export const count = (value: number) => Math.round(value).toLocaleString("en-US");
/** "340 ms" or "1.2 s". */
export const time = (ms: number) => (ms < 995 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
export const sum = (rows: readonly { count: number }[]) => rows.reduce((all, row) => all + row.count, 0);

export const number = (value: number | string, note?: string): Shown => ({ kind: "number", value: typeof value === "number" ? count(value) : value, note });

/** Adds up rows with the same name, the biggest first. */
export function most<Row extends { count: number }>(rows: readonly Row[], nameOf: (row: Row) => string, howMany = 10): { name: string; count: number }[] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(nameOf(row), (totals.get(nameOf(row)) ?? 0) + row.count);
  return [...totals].map(([name, total]) => ({ name, count: total })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, howMany);
}

export const list = (rows: { name: string; count?: number; value?: string; note?: string; log?: LogSearch }[], empty = "Nothing yet."): Shown => ({ kind: "list", rows: rows.map((row) => ({ name: row.name, value: row.value ?? count(row.count ?? 0), note: row.note, log: row.log })), empty });

/** Rows that are pages or changes, with the way to each one in Cloudflare's logs. */
export const routes = <Row extends { name: string }>(rows: readonly Row[]) => rows.map((row) => ({ ...row, log: { route: row.name } }));

/** How long each page or change took, with P95 and P50 once over the times. Put ABOUT_SPEEDS on the card, because not everyone knows what P95 is. */
export function speeds(rows: readonly Speed[], empty = "Nothing yet."): Extract<Shown, { kind: "speeds" }> {
  const kinds = new Set(rows.map(({ kind }) => kind));
  return { kind: "speeds", of: kinds.size > 1 ? "Page or change" : kinds.has("action") ? "Change" : "Page", rows: routes(rows.map(({ route, middle, slow }) => ({ name: route, slow: time(slow), middle: time(middle) }))), empty };
}
/** A page that few people opened has a slowest time that says little. */
const ENOUGH = 10;
export const slowestFirst = (rows: readonly Speed[]) => rows.filter((row) => row.count >= ENOUGH).sort((a, b) => b.slow - a.slow);
export const ABOUT_SPEEDS = "19 of 20 were faster than P95. Half were faster than P50, the usual time.";

/**
 * A bar for each day, split by name. A name's place decides its color, so give `names` in one order when you know them.
 * A graph can tell six apart, so with more, all but the five biggest are "Everything else".
 */
export function byDay<Row extends { day: string; count: number }>(read: Pick<Read, "allDays">, rows: readonly Row[], nameOf: (row: Row) => string, names?: readonly string[]): Extract<Shown, { kind: "days" }> {
  const found = names ?? most(rows, nameOf, Number.MAX_SAFE_INTEGER).map(({ name }) => name);
  const own = found.length > PARTS ? found.slice(0, PARTS - 1) : found;
  const parts = [...own, ...(found.length > PARTS ? [REST] : [])].map((name) => ({ id: name, name }));
  const days = new Map(read.allDays.map((day) => [day, {} as Record<string, number>]));
  for (const row of rows) {
    const values = days.get(row.day);
    if (!values) continue;
    const name = own.includes(nameOf(row)) ? nameOf(row) : REST;
    values[name] = (values[name] ?? 0) + row.count;
  }
  return { kind: "days", parts, days: [...days].map(([day, values]) => ({ day, values })) };
}
