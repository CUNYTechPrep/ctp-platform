// Reads the counts that usage.ts writes. They're by the pattern of a page, so there's nobody in them.

import { z } from "zod";

import type { RuntimeEnv } from "../env";
import { askCloudflare, connectionOf } from "./cloudflare";
import { logError } from "./log";
import { BROWSER_KIND, MEASURES, type Measure } from "./page-speed";
import { FLAG_KIND, type UsagePoint } from "./usage";

export type Use = { /** Like 2027-03-01, in UTC. */ day: string; route: string; kind: UsagePoint["kind"]; result: UsagePoint["result"]; count: number };
/** In milliseconds. Half were faster than `middle`, and 19 of 20 were faster than `slow`. */
export type Speed = { route: string; kind: UsagePoint["kind"]; count: number; middle: number; slow: number };
/** How long one thing took in the browser, for one kind of page. */
export type BrowserSpeed = Speed & { measure: Measure };
/** How often a flag was checked on one day, and whether the feature was on. */
export type FlagUse = { day: string; key: string; on: boolean; count: number };
export type Counts = { state: "ok" | "sample"; uses: Use[]; speeds: Speed[]; browser: BrowserSpeed[] } | { state: "off" | "unavailable" };

const kind = z.enum(["page", "action"]);
/** Cloudflare gives some whole numbers as text. */
const amount = z.coerce.number().min(0);
const usesSchema = z.object({ data: z.array(z.object({ day: z.iso.date(), route: z.string(), kind, result: z.enum(["ok", "sent on", "refused", "failed"]), total: amount })) });
const flagsSchema = z.object({ data: z.array(z.object({ day: z.iso.date(), key: z.string(), result: z.enum(["on", "off"]), total: amount })) });
const speedsSchema = z.object({ data: z.array(z.object({ route: z.string(), kind, total: amount, middle: amount, slow: amount })) });
const browserSchema = z.object({ data: z.array(z.object({ route: z.string(), measure: z.enum(MEASURES), total: amount, middle: amount, slow: amount })) });

/** The dataset of each Worker (wrangler.jsonc). A test compares them. */
export const DATASETS: Record<string, string> = { "ctp-platform": "ctp_usage", "ctp-platform-staging": "ctp_usage_staging" };

/** From the start of the first day, so that day isn't cut in half. */
const since = (days: number) => `timestamp >= toStartOfDay(NOW() - INTERVAL '${days - 1}' DAY)`;

/** Flags and what browsers send are in the same dataset, with a kind of their own. */
const USES = "blob2 IN ('page', 'action')";

export async function readCounts(env: RuntimeEnv, days: 7 | 30, fetcher: typeof fetch = fetch): Promise<Counts> {
  const connection = connectionOf(env);
  const dataset = connection && Object.hasOwn(DATASETS, connection.worker) ? DATASETS[connection.worker] : null;
  if (!connection || !dataset) return { state: "off" };
  let status: number | null = null;
  const ask = (query: string) => askCloudflare(connection, "analytics_engine/sql", query, fetcher, (each) => (status = each));
  try {
    const [uses, speeds, browser] = await Promise.all([
      // Cloudflare gives 10,000 rows at most. The biggest ones first, so only small ones could be missing.
      ask(`SELECT formatDateTime(timestamp, '%Y-%m-%d') AS day, blob1 AS route, blob2 AS kind, blob4 AS result, SUM(_sample_interval) AS total FROM ${dataset} WHERE ${since(days)} AND ${USES} GROUP BY day, route, kind, result ORDER BY total DESC LIMIT 10000 FORMAT JSON`),
      // Without the ones that only send someone on, because they're fast.
      ask(`SELECT blob1 AS route, blob2 AS kind, SUM(_sample_interval) AS total, quantileExactWeighted(0.5)(double1, _sample_interval) AS middle, quantileExactWeighted(0.95)(double1, _sample_interval) AS slow FROM ${dataset} WHERE ${since(days)} AND blob4 != 'sent on' AND ${USES} GROUP BY route, kind ORDER BY total DESC LIMIT 1000 FORMAT JSON`),
      ask(`SELECT blob1 AS route, blob3 AS measure, SUM(_sample_interval) AS total, quantileExactWeighted(0.5)(double1, _sample_interval) AS middle, quantileExactWeighted(0.95)(double1, _sample_interval) AS slow FROM ${dataset} WHERE ${since(days)} AND blob2 = '${BROWSER_KIND}' GROUP BY route, measure ORDER BY total DESC LIMIT 1000 FORMAT JSON`),
    ]);
    return {
      state: "ok",
      uses: usesSchema.parse(uses).data.map(({ total, ...use }) => ({ ...use, count: total })),
      speeds: speedsSchema.parse(speeds).data.map(({ total, ...speed }) => ({ ...speed, count: total })),
      browser: browserSchema.parse(browser).data.map(({ total, ...speed }) => ({ ...speed, kind: "page" as const, count: total })),
    };
  } catch (error) {
    logError("dashboard.counts.no_answer", { status }, error);
    return { state: "unavailable" };
  }
}

/** The checks of every feature flag. */
export async function readFlagCounts(env: RuntimeEnv, days: 7 | 30, fetcher: typeof fetch = fetch): Promise<{ state: "ok"; uses: FlagUse[] } | { state: "off" | "unavailable" }> {
  const connection = connectionOf(env);
  const dataset = connection && Object.hasOwn(DATASETS, connection.worker) ? DATASETS[connection.worker] : null;
  if (!connection || !dataset) return { state: "off" };
  let status: number | null = null;
  try {
    const answer = await askCloudflare(connection, "analytics_engine/sql", `SELECT formatDateTime(timestamp, '%Y-%m-%d') AS day, blob1 AS key, blob4 AS result, SUM(_sample_interval) AS total FROM ${dataset} WHERE ${since(days)} AND blob2 = '${FLAG_KIND}' GROUP BY day, key, result ORDER BY total DESC LIMIT 10000 FORMAT JSON`, fetcher, (each) => (status = each));
    return { state: "ok", uses: flagsSchema.parse(answer).data.map(({ day, key, result, total }) => ({ day, key, on: result === "on", count: total })) };
  } catch (error) {
    logError("dashboard.counts.no_answer", { status }, error);
    return { state: "unavailable" };
  }
}
