// Reads and sets the limits of CTP's classroom router (docs/ai.md): what a key can spend, and
// how many tokens a request can have. The router enforces them. Server only. The route checks that it's staff.

import { z } from "zod";

import type { Db } from "../auth/store";
import type { Router } from "./create-router-key";
import { LIMIT_ORDER, TOKEN_ORDER, type LimitName, type RouterLimit, type RouterLimits, type TokenLimit, type TokenName } from "./limit-names";
import { ask, checkChange, makeChange, nextToKeys, ofKey, type Change, type SaveResult } from "./router-change";
import { routerIdSchema } from "./router-keys";
import { auditNoteSchema } from "../admin/audit-note";
import { logError } from "../observability/log";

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
    note: auditNoteSchema,
  })
  .refine(({ limits, tokens }) => limits ?? tokens);
/** Limits for one key alone. Null goes back to the one for every key. */
export const keyLimitsSchema = z.object({ routerId: routerIdSchema, limits: z.partialRecord(z.enum(LIMIT_ORDER as [LimitName, ...LimitName[]]), amount.max(1_000_000).nullable()).refine(notEmpty), note: auditNoteSchema });
/** A higher prompt limit for one key. Null goes back to the one for every key. */
export const promptLimitSchema = z.object({ routerId: routerIdSchema, tokens: count.max(MOST_TOKENS).nullable(), note: auditNoteSchema });

function toLimits(answer: unknown): { limits: RouterLimit[]; tokens?: TokenLimit[] } {
  const { limits, tokens } = answerSchema.parse(answer);
  const all = LIMIT_ORDER.flatMap((name) => (limits[name] ? [{ name, value: limits[name].value, standard: limits[name].default, set: limits[name].set, max: limits[name].max, unit: limits[name].unit, period: limits[name].period }] : []));
  const each = TOKEN_ORDER.flatMap((name) => (tokens?.[name] ? [{ name, value: tokens[name].value, standard: tokens[name].default, set: tokens[name].set, min: tokens[name].min, max: tokens[name].max }] : []));
  return { limits: all, ...(each.length > 0 ? { tokens: each } : {}) };
}

export async function readRouterLimits(router: Router | null, fetcher: typeof fetch = fetch): Promise<RouterLimits> {
  const address = nextToKeys(router, "limits");
  if (!router || !address) return { state: "off" };
  try {
    const response = await ask(router, address, 3_000, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      logError("classroom router: no limits", { status: response.status });
      return { state: "unavailable" };
    }
    return { state: "ok", ...toLimits(await response.json()) };
  } catch {
    logError("classroom router: no limits, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}

const NOT_SET_UP = { ok: false, status: 503, message: "Setting limits isn't set up yet." } as const;
/** With `check`, it only says what the change would do. */
type Asked = { actorId: string; check?: boolean };
const send = (db: Db, router: Router, check: boolean | undefined, change: Change, fetcher: typeof fetch) => (check ? checkChange(router, change, fetcher) : makeChange(db, router, change, fetcher));

export async function saveRouterLimits(db: Db, router: Router | null, { actorId, check, limits, tokens, note }: Asked & z.infer<typeof limitsSchema>, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const address = nextToKeys(router, "limits");
  if (!router || !address) return NOT_SET_UP;
  const body = { ...(limits ? { limits } : {}), ...(tokens ? { tokens } : {}) };
  return send(db, router, check, {
    address,
    body,
    audit: { actorId, targetType: "router_limits", targetId: "all", metadata: body, note },
    actions: { asked: "router_limits.change_asked", changed: "router_limits.changed", refused: "router_limits.change_refused" },
    problems: { 400: "The classroom router didn't take one of these limits. Nothing changed." },
    check: toLimits,
  }, fetcher);
}

export async function savePromptLimit(db: Db, router: Router | null, { actorId, routerId, tokens, note }: { actorId: string } & z.infer<typeof promptLimitSchema>, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  if (!router || !nextToKeys(router, "limits")) return NOT_SET_UP;
  return makeChange(db, router, {
    address: ofKey(router, routerId, "prompt-limit"),
    body: { tokens },
    audit: { actorId, targetType: "router_key", targetId: routerId, metadata: { routerId, tokens }, note },
    actions: { asked: "router_key.prompt_limit_change_asked", changed: "router_key.prompt_limit_changed", refused: "router_key.prompt_limit_change_refused" },
    problems: { 400: "It has to be higher than the limit for every key, and not over the router's highest.", 404: "The classroom router doesn't have that key." },
    check: (answer) => z.object({ id: z.literal(routerId) }).parse(answer),
  }, fetcher);
}

export async function saveKeyLimits(db: Db, router: Router | null, { actorId, check, routerId, limits, note }: Asked & z.infer<typeof keyLimitsSchema>, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  if (!router || !nextToKeys(router, "limits")) return NOT_SET_UP;
  return send(db, router, check, {
    address: ofKey(router, routerId, "limits"),
    body: { limits },
    audit: { actorId, targetType: "router_key", targetId: routerId, metadata: { routerId, limits }, note },
    actions: { asked: "router_key.limits_change_asked", changed: "router_key.limits_changed", refused: "router_key.limits_change_refused" },
    problems: { 400: "The classroom router didn't take one of these limits. Nothing changed.", 404: "The classroom router doesn't have that key." },
    check: (answer) => z.object({ id: z.literal(routerId) }).parse(answer),
  }, fetcher);
}
