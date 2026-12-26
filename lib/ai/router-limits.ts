// Reads and sets the spending limits of CTP's classroom router (docs/ai.md). They hold
// for every key, and the router enforces them. Server only. The route checks that it's staff.

import { z } from "zod";

import type { Db } from "../auth/store";
import type { Router } from "./create-router-key";
import { LIMIT_ORDER, type LimitName, type RouterLimit, type RouterLimits } from "./limit-names";

const amount = z.number().nonnegative();
const answerSchema = z.object({
  limits: z.record(z.string(), z.object({ value: amount.nullable(), default: amount.nullable(), set: z.boolean(), max: amount, unit: z.enum(["usd", "credits"]), period: z.enum(["month", "hour"]) })),
});

/** Only the ones that changed. Null goes back to the default. The router checks how high each can go. */
export const limitsSchema = z.object({
  limits: z.partialRecord(z.enum(LIMIT_ORDER as [LimitName, ...LimitName[]]), amount.max(1_000_000).nullable()).refine((limits) => Object.keys(limits).length > 0),
});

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

function toLimits(answer: unknown): RouterLimit[] {
  const { limits } = answerSchema.parse(answer);
  return LIMIT_ORDER.flatMap((name) => (limits[name] ? [{ name, value: limits[name].value, standard: limits[name].default, set: limits[name].set, max: limits[name].max, unit: limits[name].unit, period: limits[name].period }] : []));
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
    return { state: "ok", limits: toLimits(await response.json()) };
  } catch {
    console.error("classroom router: no limits, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}

export type SaveResult = { ok: true } | { ok: false; status: 422 | 502 | 503; message: string };

export async function saveRouterLimits(db: Db, router: Router | null, { actorId, limits }: { actorId: string } & z.infer<typeof limitsSchema>, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const address = router && addressOf(router);
  if (!router || !address) return { ok: false, status: 503, message: "Setting limits isn't set up yet." };
  // Written down before the router is asked, so there's no change without a record of who asked for it.
  // What came of it is a second entry. Without one, the answer was unclear or couldn't be written down.
  const write = (action: string, more: { asked?: string } = {}) => db.auditLog.create({ data: { actorId, action, targetType: "router_limits", targetId: "all", metadata: { limits, ...more } }, select: { id: true } });
  let asked: string;
  try {
    asked = (await write("router_limits.change_asked")).id;
  } catch {
    console.error("classroom router: the limits weren't sent, because the change couldn't be written down");
    return { ok: false, status: 503, message: "We couldn't write this change down, so nothing changed. Try again in a moment." };
  }
  const record = async (action: "router_limits.changed" | "router_limits.change_refused") => {
    try {
      await write(action, { asked });
    } catch {
      console.error(`classroom router: ${action} couldn't be written down, for audit entry ${asked}`);
    }
  };
  try {
    const response = await ask(router, address, 10_000, fetcher, { limits });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: the limits didn't change, status ${response.status}`);
      if (response.status < 500) await record("router_limits.change_refused");
      if (response.status === 400) return { ok: false, status: 422, message: "The classroom router didn't take one of these limits. Nothing changed." };
      if (response.status < 500) return { ok: false, status: 502, message: "The classroom router refused. Check its settings." };
      throw new Error("no clear answer");
    }
    toLimits(await response.json());
  } catch {
    console.error("classroom router: no clear answer about the limits");
    return { ok: false, status: 502, message: "We couldn't tell if that worked. Reload the page to see the limits." };
  }
  await record("router_limits.changed");
  return { ok: true };
}
