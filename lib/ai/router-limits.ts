// Reads and sets the limits of CTP's classroom router (docs/ai.md): what a key can spend, and
// how many tokens a request can have. The router enforces them. Server only. The route checks that it's staff.

import { z } from "zod";

import type { Db } from "../auth/store";
import type { Router } from "./create-router-key";
import { LIMIT_ORDER, TOKEN_ORDER, type LimitName, type RouterLimit, type RouterLimits, type TokenLimit, type TokenName } from "./limit-names";
import { routerIdSchema } from "./router-keys";

const amount = z.number().nonnegative();
const count = z.number().int().positive();
const MOST_TOKENS = 10_000_000;
const answerSchema = z.object({
  limits: z.record(z.string(), z.object({ value: amount.nullable(), default: amount.nullable(), set: z.boolean(), max: amount, unit: z.enum(["usd", "credits"]), period: z.enum(["month", "hour"]) })),
  // An older router doesn't have these, and then the page leaves them out.
  tokens: z.record(z.string(), z.object({ value: count, default: count, set: z.boolean(), min: count, max: count, unit: z.literal("tokens"), period: z.literal("request") })).optional().catch(undefined),
});

const notEmpty = (changes: object) => Object.keys(changes).length > 0;
/** Only the ones that changed. Null goes back to the default. The router checks how high each can go. */
export const limitsSchema = z
  .object({
    limits: z.partialRecord(z.enum(LIMIT_ORDER as [LimitName, ...LimitName[]]), amount.max(1_000_000).nullable()).refine(notEmpty).optional(),
    tokens: z.partialRecord(z.enum(TOKEN_ORDER as [TokenName, ...TokenName[]]), count.max(MOST_TOKENS).nullable()).refine(notEmpty).optional(),
  })
  .refine(({ limits, tokens }) => limits ?? tokens);
/** A higher prompt limit for one key. Null goes back to the one for every key. */
export const promptLimitSchema = z.object({ routerId: routerIdSchema, tokens: count.max(MOST_TOKENS).nullable() });

/** The limits are next to the list of keys, which is the address in the settings. */
const addressOf = (router: Router) => (/\/keys\/?$/.test(router.url) ? router.url.replace(/\/keys\/?$/, "/limits") : null);

const ask = (router: Router, address: string, timeout: number, fetcher: typeof fetch, body?: unknown) =>
  fetcher(address, {
    method: body ? "PUT" : "GET",
    headers: { authorization: `Bearer ${router.token}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    // A redirect could take the token to another address.
    redirect: "manual",
    signal: AbortSignal.timeout(timeout),
  });

function toLimits(answer: unknown): { limits: RouterLimit[]; tokens?: TokenLimit[] } {
  const { limits, tokens } = answerSchema.parse(answer);
  const all = LIMIT_ORDER.flatMap((name) => (limits[name] ? [{ name, value: limits[name].value, standard: limits[name].default, set: limits[name].set, max: limits[name].max, unit: limits[name].unit, period: limits[name].period }] : []));
  const each = TOKEN_ORDER.flatMap((name) => (tokens?.[name] ? [{ name, value: tokens[name].value, standard: tokens[name].default, set: tokens[name].set, min: tokens[name].min, max: tokens[name].max }] : []));
  return { limits: all, ...(each.length > 0 ? { tokens: each } : {}) };
}

export async function readRouterLimits(router: Router | null, fetcher: typeof fetch = fetch): Promise<RouterLimits> {
  const address = router && addressOf(router);
  if (!router || !address) return { state: "off" };
  try {
    const response = await ask(router, address, 3_000, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: no limits, status ${response.status}`);
      return { state: "unavailable" };
    }
    return { state: "ok", ...toLimits(await response.json()) };
  } catch {
    console.error("classroom router: no limits, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}

export type SaveResult = { ok: true } | { ok: false; status: 404 | 422 | 502 | 503; message: string };

const NOT_SET_UP = { ok: false, status: 503, message: "Setting limits isn't set up yet." } as const;

/** Sends a change. Null when the router took it. */
async function send(router: Router, address: string, body: unknown, problems: { 400: string; 404?: string }, took: (answer: unknown) => unknown, fetcher: typeof fetch): Promise<Exclude<SaveResult, { ok: true }> | null> {
  try {
    const response = await ask(router, address, 10_000, fetcher, body);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: the limits didn't change, status ${response.status}`);
      if (response.status === 400) return { ok: false, status: 422, message: problems[400] };
      if (response.status === 404 && problems[404]) return { ok: false, status: 404, message: problems[404] };
      if (response.status < 500) return { ok: false, status: 502, message: "The classroom router refused. Check its settings." };
      throw new Error("no clear answer");
    }
    took(await response.json());
    return null;
  } catch {
    console.error("classroom router: no clear answer about the limits");
    return { ok: false, status: 502, message: "We couldn't tell if that worked. Reload the page to see the limits." };
  }
}

export async function saveRouterLimits(db: Db, router: Router | null, { actorId, limits, tokens }: { actorId: string } & z.infer<typeof limitsSchema>, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const address = router && addressOf(router);
  if (!router || !address) return NOT_SET_UP;
  const change = { ...(limits ? { limits } : {}), ...(tokens ? { tokens } : {}) };
  const problem = await send(router, address, change, { 400: "The classroom router didn't take one of these limits. Nothing changed." }, toLimits, fetcher);
  if (problem) return problem;
  await db.auditLog.create({ data: { actorId, action: "router_limits.changed", targetType: "router_limits", targetId: "all", metadata: change } });
  return { ok: true };
}

export async function savePromptLimit(db: Db, router: Router | null, { actorId, routerId, tokens }: { actorId: string } & z.infer<typeof promptLimitSchema>, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  if (!router || !addressOf(router)) return NOT_SET_UP;
  const address = `${router.url.replace(/\/+$/, "")}/${encodeURIComponent(routerId)}/prompt-limit`;
  const problem = await send(router, address, { tokens }, { 400: "It has to be higher than the limit for every key, and not over the router's highest.", 404: "The classroom router doesn't have that key." }, (answer) => z.object({ id: z.literal(routerId) }).parse(answer), fetcher);
  if (problem) return problem;
  await db.auditLog.create({ data: { actorId, action: "router_key.prompt_limit_changed", targetType: "router_key", targetId: routerId, metadata: { routerId, tokens } } });
  return { ok: true };
}
