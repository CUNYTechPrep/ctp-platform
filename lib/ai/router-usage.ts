// The tokens of every request that went through CTP's classroom router, not only the platform's own (docs/ai.md).
// Server only: the token stays here. The page checks that it's staff.

import { z } from "zod";

import { stringVar, type RuntimeEnv } from "../env";
import type { Period, Used } from "./tokens";
import { logError } from "../observability/log";

const TIMEOUT_MS = 5_000;

const amount = z.number().nonnegative();
const counts = z.object({
  model: z.string().min(1),
  requests: amount, tokens_in: amount, tokens_out: amount,
  // Null when the model's provider didn't say. An older router has no `_of`, and says 0 for that too.
  cached_read: amount.nullish(), cached_write: amount.nullish(), cached_read_of: amount.optional(), cached_write_of: amount.optional(),
});
const keyRow = counts.extend({ key_id: z.string().min(1), key: z.string().catch("") });
const dayRow = counts.extend({ day: z.string().regex(/^\d{4}-\d\d-\d\d$/) });

export type RouterUsageRow = { keyId: string; keyName: string; model: string; used: Used };
export type RouterUsage = { state: "off" } | { state: "unavailable" } | { state: "ok"; rows: RouterUsageRow[]; /** There were more rows than the router gives at once. */ more: boolean };
export type RouterDayRow = { /** In UTC, like 2027-03-01. */ day: string; model: string; used: Used };
export type RouterDays = { state: "off" } | { state: "unavailable" } | { state: "ok"; rows: RouterDayRow[] };

/** Without a count of what it's about, only more than 0 says something. */
const told = (value: number | null | undefined, of: number | undefined) => (value && value > 0 ? value : of ? 0 : null);

const toUsed = (row: z.infer<typeof counts>): Used => ({ requests: row.requests, tokensIn: row.tokens_in, tokensOut: row.tokens_out, tokensCached: told(row.cached_read, row.cached_read_of), tokensStored: told(row.cached_write, row.cached_write_of), cachedOf: row.cached_read_of ?? 0, people: 0 });

/** The list of keys is the address we have, and the usage is next to it. Without tokens a row has nothing to show. */
async function read<Row extends Omit<z.infer<typeof counts>, "model">>(env: RuntimeEnv, days: Period, by: string, schema: z.ZodType<Row>, fetcher: typeof fetch, /** Also rows without tokens, like pictures and speech. */ all = false): Promise<{ state: "off" } | { state: "unavailable" } | { state: "ok"; rows: Row[]; more: boolean }> {
  const [url, token] = ["CLASSROOM_ROUTER_USAGE_URL", "CLASSROOM_ROUTER_USAGE_TOKEN"].map((name) => stringVar(env, name));
  if (!url || !token || !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|\/)).*\/keys$/.test(url)) return { state: "off" };
  try {
    const response = await fetcher(`${url.replace(/\/keys$/, "/usage")}?days=${days}&by=${by}&limit=5000`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      logError("classroom router: no usage", { status: response.status });
      return { state: "unavailable" };
    }
    const { rows, more = false } = z.object({ rows: z.array(schema), more: z.boolean().optional() }).parse(await response.json());
    return { state: "ok", more, rows: rows.filter((row) => all || row.tokens_in + row.tokens_out > 0) };
  } catch {
    logError("classroom router: no usage, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}

/** What each key used of each model. */
export async function readRouterUsage(env: RuntimeEnv, days: Period, fetcher: typeof fetch = fetch): Promise<RouterUsage> {
  const usage = await read(env, days, "key,model", keyRow, fetcher);
  return usage.state === "ok" ? { ...usage, rows: usage.rows.map((row) => ({ keyId: row.key_id, keyName: row.key || row.key_id, model: row.model, used: toUsed(row) })) } : usage;
}

/** What all keys used each day, of each model. */
export async function readRouterDays(env: RuntimeEnv, days: Period, fetcher: typeof fetch = fetch): Promise<RouterDays> {
  const usage = await read(env, days, "day,model", dayRow, fetcher);
  return usage.state === "ok" ? { state: "ok", rows: usage.rows.map((row) => ({ day: row.day, model: row.model, used: toUsed(row) })) } : usage;
}

/** What one key did in the last 30 days: how many requests and tokens, and the last day with one, in UTC. */
export type KeyUse30 = { requests: number; tokens: number; lastDay: string | null };
/** Null when the router didn't say. The caller checks whose key it is. */
export async function readKeyUse(env: RuntimeEnv, routerId: string, fetcher: typeof fetch = fetch): Promise<KeyUse30 | null> {
  const usage = await read(env, 30, `day&key=${encodeURIComponent(routerId)}`, dayRow.omit({ model: true }), fetcher, true);
  if (usage.state !== "ok") return null;
  const used = usage.rows.filter(({ requests }) => requests > 0);
  return { requests: used.reduce((sum, row) => sum + row.requests, 0), tokens: used.reduce((sum, row) => sum + row.tokens_in + row.tokens_out, 0), lastDay: used.map(({ day }) => day).sort().at(-1) ?? null };
}
