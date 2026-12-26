// The tokens of every request that went through CTP's classroom router, not only the platform's own (docs/ai.md).
// Server only: the token stays here. The page checks that it's staff.

import { z } from "zod";

import { stringVar, type RuntimeEnv } from "../env";
import type { Period, Used } from "./tokens";

const TIMEOUT_MS = 5_000;

const amount = z.number().nonnegative();
const rowSchema = z.object({
  key_id: z.string().min(1), key: z.string().catch(""), model: z.string().min(1),
  requests: amount, tokens_in: amount, tokens_out: amount,
  // Null when the model's provider didn't say. An older router has no `_of`, and says 0 for that too.
  cached_read: amount.nullish(), cached_write: amount.nullish(), cached_read_of: amount.optional(), cached_write_of: amount.optional(),
});
const answerSchema = z.object({ rows: z.array(rowSchema), more: z.boolean().optional() });

export type RouterUsageRow = { keyId: string; keyName: string; model: string; used: Used };
export type RouterUsage = { state: "off" } | { state: "unavailable" } | { state: "ok"; rows: RouterUsageRow[]; /** There were more rows than the router gives at once. */ more: boolean };

/** Without a count of what it's about, only more than 0 says something. */
const told = (value: number | null | undefined, of: number | undefined) => (value && value > 0 ? value : of ? 0 : null);

/** The list of keys is the address we have, and the usage is next to it. */
export async function readRouterUsage(env: RuntimeEnv, days: Period, fetcher: typeof fetch = fetch): Promise<RouterUsage> {
  const [url, token] = ["CLASSROOM_ROUTER_USAGE_URL", "CLASSROOM_ROUTER_USAGE_TOKEN"].map((name) => stringVar(env, name));
  if (!url || !token || !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|\/)).*\/keys$/.test(url)) return { state: "off" };
  try {
    const response = await fetcher(`${url.replace(/\/keys$/, "/usage")}?days=${days}&by=key,model&limit=5000`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: no usage, status ${response.status}`);
      return { state: "unavailable" };
    }
    const { rows, more = false } = answerSchema.parse(await response.json());
    return {
      state: "ok",
      more,
      rows: rows
        .filter((row) => row.tokens_in + row.tokens_out > 0)
        .map((row) => ({
          keyId: row.key_id, keyName: row.key || row.key_id, model: row.model,
          used: { requests: row.requests, tokensIn: row.tokens_in, tokensOut: row.tokens_out, tokensCached: told(row.cached_read, row.cached_read_of), tokensStored: told(row.cached_write, row.cached_write_of), cachedOf: row.cached_read_of ?? 0, people: 0 },
        })),
    };
  } catch {
    console.error("classroom router: no usage, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}
