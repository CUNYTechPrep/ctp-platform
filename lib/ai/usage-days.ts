// What all keys used, day by day. No server code, so the page's parts and their stories can use it.

import type { RouterDayRow } from "./router-usage";
import { sumUsed, type Period, type Used } from "./tokens";

const DAY = 24 * 60 * 60 * 1000;
const OTHER = "Other models";

/** Every day of the period, also the ones with nothing, for a graph with the five most used models and the rest together. */
export function graphOfDays(rows: RouterDayRow[], period: Period, now: Date): { parts: { id: string; name: string }[]; days: { day: string; values: Record<string, number> }[] } {
  const perModel = new Map<string, number>();
  for (const { model, used } of rows) perModel.set(model, (perModel.get(model) ?? 0) + used.tokensIn + used.tokensOut);
  const models = [...perModel].sort(([a, most], [b, more]) => more - most || a.localeCompare(b)).map(([model]) => model);
  const own = new Set(models.slice(0, models.length > 6 ? 5 : 6));
  const parts = [...[...own].map((model) => ({ id: model, name: model })), ...(own.size < models.length ? [{ id: "", name: OTHER }] : [])];
  const days = Array.from({ length: period + 1 }, (_, index) => ({ day: new Date(now.getTime() - (period - index) * DAY).toISOString().slice(0, 10), values: {} as Record<string, number> }));
  const byDay = new Map(days.map(({ day, values }) => [day, values]));
  for (const { day, model, used } of rows) {
    const values = byDay.get(day);
    const part = own.has(model) ? model : "";
    if (values) values[part] = (values[part] ?? 0) + used.tokensIn + used.tokensOut;
  }
  return { parts, days };
}

export const allTogether = (rows: { used: Used }[]) => sumUsed(rows.map(({ used }) => used));
