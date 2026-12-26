// Reads what each Claude Code key spent from CTP's classroom router (docs/ai.md).
// Server only: the token stays here, and a fellow's page gets only their own key's sums.

import { z } from "zod";

import { readRuntimeEnv, stringVar, type RuntimeEnv } from "../env";
import type { CodeUse } from "./code-use";

const TIMEOUT_MS = 3_000;
const KEEP_MS = 60_000;

const answerSchema = z.object({
  keys: z.array(z.object({ id: z.string().min(1), name: z.string().catch(""), scopes: z.array(z.string()).catch([]), expires: z.iso.datetime().optional().catch(undefined), state: z.enum(["paused", "off"]).optional().catch(undefined), code_usd_used_this_month: z.number().nonnegative().optional(), code_usd_per_month: z.number().nonnegative().optional() })),
});

export async function readCodeUse(env: RuntimeEnv, fetcher: typeof fetch = fetch): Promise<CodeUse> {
  const [url, token] = ["CLASSROOM_ROUTER_USAGE_URL", "CLASSROOM_ROUTER_USAGE_TOKEN"].map((name) => stringVar(env, name));
  if (!url || !token) return { state: "off" };
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)) {
    console.error("classroom router: CLASSROOM_ROUTER_USAGE_URL has to start with https://, so it's off");
    return { state: "off" };
  }
  try {
    // A redirect could take the token to another address.
    const response = await fetcher(url, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: no Claude Code numbers, status ${response.status}`);
      return { state: "unavailable" };
    }
    const { keys } = answerSchema.parse(await response.json());
    return {
      state: "ok",
      keys: keys.flatMap(({ id, name, scopes, expires, state, code_usd_used_this_month: used, code_usd_per_month: limit }) => (scopes.includes("code") && used !== undefined && limit !== undefined ? [{ id, name: name || id, used, limit, ...(expires ? { expires } : {}), ...(state ? { state } : {}) }] : [])),
      models: keys.flatMap(({ id, name, scopes, expires, state }) => (scopes.length > 0 && !scopes.includes("code") ? [{ id, name: name || id, ...(expires ? { expires } : {}), ...(state ? { state } : {}) }] : [])),
    };
  } catch {
    console.error("classroom router: no Claude Code numbers, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}

let kept: { at: number; use: CodeUse } | null = null;

/** After a change, so the next page asks again. Other servers can still have the old answer for a minute. */
export function forgetCodeUse(): void {
  kept = null;
}

/** The same answer for a minute, also when there was none, so a slow router doesn't slow every page. */
export async function getCodeUse(): Promise<CodeUse> {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.use;
  const use = await readCodeUse(await readRuntimeEnv());
  kept = { at: Date.now(), use };
  return use;
}
