// Reads what each key spent, and its limits, from CTP's classroom router (docs/ai.md).
// Server only: the token stays here, and a fellow's page gets only their own key's sums.

import { z } from "zod";

import { readRuntimeEnv, stringVar, type RuntimeEnv } from "../env";
import type { CodeUse } from "./code-use";
import { partsOf, readsPrompts, type KeyPart } from "./limit-names";
import { logError } from "../observability/log";
import { isSample } from "../staging/samples";

const TIMEOUT_MS = 3_000;
const KEEP_MS = 60_000;

const answerSchema = z.object({
  keys: z.array(z.object({ id: z.string().min(1), name: z.string().catch(""), scopes: z.array(z.string()).optional().catch(undefined), expires: z.iso.datetime().optional().catch(undefined), state: z.enum(["paused", "off"]).optional().catch(undefined), shares: z.string().min(1).optional().catch(undefined), code_usd_used_this_month: z.number().nonnegative().optional(), code_usd_per_month: z.number().nonnegative().optional(), budgets: z.record(z.string(), z.unknown()).optional().catch(undefined), prompt_tokens: z.object({ limit: z.number().int().positive(), own: z.number().int().positive().nullable() }).optional().catch(undefined) })),
  shared_limits: z.literal(true).optional().catch(undefined),
});
/** Only null is no limit. Anything else that isn't a number is something we don't know. */
const budgetSchema = z.object({ used: z.number().nonnegative(), limit: z.number().nonnegative().nullable(), unit: z.enum(["usd", "credits"]), period: z.enum(["month", "hour"]), own: z.literal(true).optional().catch(undefined) });

/** What a key used of each part it works for. Undefined when the router left one out, because a list with a gap looks complete. */
function toParts(scopes: string[], budgets: Record<string, unknown> | undefined): KeyPart[] | undefined {
  const parts: KeyPart[] = [];
  for (const name of partsOf(scopes)) {
    // An older router doesn't have this one.
    if (name === "claude_month" && budgets?.[name] === undefined) continue;
    const { success, data } = budgetSchema.safeParse(budgets?.[name]);
    if (!success) return undefined;
    const { own, ...rest } = data;
    parts.push({ name, ...rest, ...(own ? { own } : {}) });
  }
  return parts.length > 0 ? parts : undefined;
}

export async function readCodeUse(env: RuntimeEnv, fetcher: typeof fetch = fetch): Promise<CodeUse> {
  const [url, token] = ["CLASSROOM_ROUTER_USAGE_URL", "CLASSROOM_ROUTER_USAGE_TOKEN"].map((name) => stringVar(env, name));
  if (!url || !token) return { state: "off" };
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)) {
    logError("router.code_usage.wrong_address");
    return { state: "off" };
  }
  try {
    // A redirect could take the token to another address.
    const response = await fetcher(url, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      logError("router.code_usage.refused", { status: response.status });
      return { state: "unavailable" };
    }
    const { keys, shared_limits: sharing } = answerSchema.parse(await response.json());
    const all = keys.map(({ expires, state, shares, budgets, prompt_tokens: prompt, scopes: can, ...key }) => {
      const scopes = can ?? [];
      const parts = toParts(scopes, budgets);
      return { ...key, scopes, listed: can !== undefined, about: { id: key.id, name: key.name || key.id, ...(expires ? { expires } : {}), ...(state ? { state } : {}), ...(shares ? { shares } : {}), ...(parts ? { parts } : {}), ...(prompt && readsPrompts(scopes) ? { prompt } : {}), ...(can ? { can } : {}) } };
    });
    return {
      state: "ok",
      ...(sharing ? { sharing } : {}),
      listed: keys.map(({ id }) => id),
      keys: all.flatMap(({ about, scopes, code_usd_used_this_month: used, code_usd_per_month: limit }) => (scopes.includes("code") && used !== undefined && limit !== undefined ? [{ ...about, used, limit }] : [])),
      // One that has nothing left is still a key.
      models: all.flatMap(({ about, scopes, listed }) => (listed && !scopes.includes("code") ? [about] : [])),
    };
  } catch {
    logError("router.code_usage.no_answer");
    return { state: "unavailable" };
  }
}

let kept: { at: number; from: string | undefined; use: CodeUse } | null = null;

/** After a change, so the next page asks again. Other servers can still have the old answer for a minute. */
export function forgetCodeUse(): void {
  kept = null;
}

/** The same answer for a minute, also when there was none, so a slow router doesn't slow every page. */
export async function getCodeUse(): Promise<CodeUse> {
  const env = await readRuntimeEnv();
  // A made-up person on staging has settings of their own, in the same Worker.
  const from = isSample(env) ? "made-up" : stringVar(env, "CLASSROOM_ROUTER_USAGE_URL");
  if (kept && kept.from === from && Date.now() - kept.at < KEEP_MS) return kept.use;
  const now = await readCodeUse(env);
  // Pages can show some of the keys to some people, so they don't get the ids of all.
  const use: CodeUse = now.state === "ok" ? { ...now, listed: undefined } : now;
  kept = { at: Date.now(), from, use };
  return use;
}
