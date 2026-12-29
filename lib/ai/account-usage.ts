// How much of an AI account was used, for the EPL partner who owns it: the real total of everyone on it, this month and
// in the months before. It's never split by person, and the platform doesn't even ask the router for that.
//
// The numbers come from the router's usage database. Everyone who used the account counts, also after they were
// removed. Months are in UTC. Server only.

import { z } from "zod";

import type { Router } from "./create-router-key";
import { ask, nextToKeys } from "./router-change";
import { logError } from "../observability/log";

const MONTHS_BEFORE = 3;

export type MonthSoFar = { state: "ok"; /** What the tokens cost, in dollars. */ usd: number; /** With what was read from the cache. Null when the router has the cost only. */ tokensIn: number | null; tokensOut: number | null } | { state: "unavailable" };
export type FinishedMonth = { /** Like 2027-02. */ month: string } & (
  | { state: "ok"; /** With what was read from the cache. */ tokensIn: number; tokensOut: number }
  /** It has the cost only. */
  | { state: "no-tokens" }
);

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

const tokens = z.number().nonnegative().nullish().transform((count) => count ?? null);
// Only the usage database can filter by account. Another source would have what every account spent.
const reportSchema = z.object({ source: z.literal("d1"), since: z.iso.date().nullable(), total: z.object({ est_usd: z.number().nonnegative(), tokens_in: tokens, tokens_out: tokens }), rows: z.array(z.object({ backend: z.string().optional() })).default([]) });
type Report = z.infer<typeof reportSchema>;

async function readReport(router: Router | null, backend: string, from: string, to: string, fetcher: typeof fetch): Promise<Report | null> {
  const address = nextToKeys(router, "usage");
  if (!router || !address) return null;
  try {
    const response = await ask(router, `${address}?${new URLSearchParams({ backend, by: "backend", from, to })}`, 5_000, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`status ${response.status}`);
    }
    const report = reportSchema.parse(await response.json());
    if (report.rows.some((row) => row.backend !== undefined && row.backend !== backend)) throw new Error("not the account we asked for");
    return report;
  } catch {
    logError("router.account_usage.no_answer");
    return null;
  }
}

/** This month until now. */
export async function loadThisMonth(router: Router | null, { backend, now }: { backend: string; now: Date }, fetcher: typeof fetch = fetch): Promise<MonthSoFar> {
  const today = dayOf(now);
  const report = await readReport(router, backend, `${today.slice(0, 7)}-01`, today, fetcher);
  return report ? { state: "ok", usd: report.total.est_usd, tokensIn: report.total.tokens_in, tokensOut: report.total.tokens_out } : { state: "unavailable" };
}

/** The months that are over, the newest first, without the ones that started before the day of `since`. Null without an answer. */
export async function loadMonths(router: Router | null, { backend, since, now }: { backend: string; since: Date; now: Date }, fetcher: typeof fetch = fetch): Promise<FinishedMonth[] | null> {
  const months = await Promise.all(
    Array.from({ length: MONTHS_BEFORE }, async (_, index): Promise<FinishedMonth[] | null> => {
      const first = (back: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
      const from = dayOf(first(index + 1));
      if (from < dayOf(since)) return [];
      const to = dayOf(new Date(first(index).getTime() - DAY_MS));
      const report = await readReport(router, backend, from, to, fetcher);
      if (!report) return null;
      // The database has nothing from before its first day.
      if (report.since === null || report.since > to) return [];
      const month = from.slice(0, 7);
      const { est_usd, tokens_in, tokens_out } = report.total;
      // An older month can have only what it cost.
      const [tokensIn, tokensOut] = [tokens_in ?? 0, tokens_out ?? 0];
      return [tokensIn + tokensOut === 0 && est_usd > 0 ? { month, state: "no-tokens" } : { month, state: "ok", tokensIn, tokensOut }];
    }),
  );
  return months.some((month) => month === null) ? null : months.flatMap((month) => month ?? []);
}
