// Makes a key for someone in CTP's classroom router (docs/ai.md).
// Server only. The key goes to the staff member who asked and nowhere else: it's
// never saved, logged or put in an error. The route checks that it's staff.

import { z } from "zod";

import type { Db } from "../auth/store";
import { stringVar, type RuntimeEnv } from "../env";
import { stopsAfter } from "./key-dates";
import { setKeyState } from "./stop-router-key";
import { KEY_KINDS, linkKey, refusalFor, routerIdSchema, type KeyKind } from "./router-keys";

const TIMEOUT_MS = 10_000;

export const createKeySchema = z.object({ userId: z.string().min(1).max(64), kind: z.enum(KEY_KINDS), /** Null for a key without an end. */ lastDay: z.string().max(20).nullable() });

const answerSchema = z.object({ id: routerIdSchema, key: z.string().regex(/^sk-[\w-]{8,200}$/), scopes: z.array(z.string()), expires: z.iso.datetime().optional() });

export type Router = { url: string; token: string };

/** The router with one of its tokens, each of which can do one thing. Null when it isn't set up. The address is the one that has the numbers too. */
export function routerWith(env: RuntimeEnv, tokenName: "CLASSROOM_ROUTER_CREATE_TOKEN" | "CLASSROOM_ROUTER_PAUSE_TOKEN"): Router | null {
  const [url, token] = ["CLASSROOM_ROUTER_USAGE_URL", tokenName].map((name) => stringVar(env, name));
  if (!url || !token || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)) return null;
  return { url, token };
}

export const keyMaker = (env: RuntimeEnv) => routerWith(env, "CLASSROOM_ROUTER_CREATE_TOKEN");

type Made = { made: "yes"; id: string; key: string; expires: string | null } | { made: "no" } | { made: "unknown" };

/** "no" only when the router said so. Without a clear answer there may be a key. */
async function makeKey({ url, token }: Router, kind: KeyKind, expires: Date | null, fetcher: typeof fetch): Promise<Made> {
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
      // The router puts key names in its logs, so there's no name of a person in it. Without
      // scopes the router gives every model but code.
      body: JSON.stringify({ name: `${kind.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`, ...(kind === "CODE" ? { scopes: ["code"] } : {}), ...(expires ? { expires: expires.toISOString() } : {}) }),
      // A redirect could take the token to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: no new key, status ${response.status}`);
      return { made: response.status >= 500 ? "unknown" : "no" };
    }
    const { id, key, scopes, expires: end = null } = answerSchema.parse(await response.json());
    if (kind === "CODE" ? scopes.join() !== "code" : scopes.length === 0 || scopes.includes("code")) throw new Error("other scopes");
    return { made: "yes", id, key, expires: end };
  } catch {
    // Says nothing about the error, because a schema error can have parts of the answer in it.
    console.error("classroom router: no clear answer about a new key");
    return { made: "unknown" };
  }
}

export type CreateResult = { ok: true; key: string; linked: boolean; /** From the router, so it's only here when the key really stops. */ expires: string | null } | { ok: false; status: 404 | 409 | 422 | 502 | 503; message: string };

export async function createRouterKey(db: Db, router: Router | null, { actorId, userId, kind, lastDay }: { actorId: string; userId: string; kind: KeyKind; lastDay: string | null }, fetcher: typeof fetch = fetch, stopper: Router | null = null): Promise<CreateResult> {
  if (!router) return { ok: false, status: 503, message: "Creating keys isn't set up yet." };
  const expires = lastDay === null ? null : stopsAfter(lastDay, new Date());
  if (lastDay !== null && !expires) return { ok: false, status: 422, message: "Pick a last day from today on, and not more than five years away." };
  const refusal = await refusalFor(db, userId);
  if (refusal) return refusal;

  const made = await makeKey(router, kind, expires, fetcher);
  if (made.made === "no") return { ok: false, status: 502, message: "The classroom router refused to make a key. Check its settings." };
  if (made.made === "unknown") return { ok: false, status: 502, message: "We couldn't tell if the key was made. Look for a new one in the table in a minute, before you try again." };

  // From here on there is a key, and nobody can see it a second time. So whatever goes wrong, they get it.
  let linked = false;
  try {
    await db.auditLog.create({ data: { actorId, action: "router_key.created", targetType: "user", targetId: userId, metadata: { routerId: made.id, kind } } });
    linked = (await linkKey(db, { actorId, routerId: made.id, kind, userId })).ok;
    // Staff closed the account while the router made the key. Nobody should have this one.
    if (!linked && stopper && (await db.user.findUnique({ where: { id: userId }, select: { status: true } }))?.status === "CLOSED" && (await setKeyState(db, stopper, { actorId, routerId: made.id, state: "off" }, fetcher)).ok) {
      return { ok: false, status: 409, message: "Their account was removed just now, so the new key was turned off again." };
    }
  } catch {
    console.error("router keys: a new key isn't linked to its person");
  }
  return { ok: true, key: made.key, linked, expires: made.expires };
}
