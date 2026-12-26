// Makes a key for a fellow in CTP's classroom router (docs/ai.md).
// Server only. The key goes to the staff member who asked and nowhere else: it's
// never saved, logged or put in an error. The route checks that it's staff.

import { z } from "zod";

import type { Db } from "../auth/store";
import { stringVar, type RuntimeEnv } from "../env";
import { KEY_KINDS, linkKey, refusalFor, routerIdSchema, type KeyKind } from "./router-keys";

const TIMEOUT_MS = 10_000;

export const createKeySchema = z.object({ userId: z.string().min(1).max(64), kind: z.enum(KEY_KINDS) });

const answerSchema = z.object({ id: routerIdSchema, key: z.string().regex(/^sk-[\w-]{8,200}$/), scopes: z.array(z.string()) });

type Router = { url: string; token: string };

/** Null when it isn't set up. The address is the one that has the numbers too. */
export function keyMaker(env: RuntimeEnv): Router | null {
  const [url, token] = ["CLASSROOM_ROUTER_USAGE_URL", "CLASSROOM_ROUTER_CREATE_TOKEN"].map((name) => stringVar(env, name));
  if (!url || !token || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)) return null;
  return { url, token };
}

type Made = { made: "yes"; id: string; key: string } | { made: "no" } | { made: "unknown" };

/** "no" only when the router said so. Without a clear answer there may be a key. */
async function makeKey({ url, token }: Router, kind: KeyKind, fetcher: typeof fetch): Promise<Made> {
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
      // The router puts key names in its logs, so there's no name of a person in it. Without
      // scopes the router gives every model but code.
      body: JSON.stringify({ name: `${kind.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`, ...(kind === "CODE" ? { scopes: ["code"] } : {}) }),
      // A redirect could take the token to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: no new key, status ${response.status}`);
      return { made: response.status >= 500 ? "unknown" : "no" };
    }
    const { id, key, scopes } = answerSchema.parse(await response.json());
    if (kind === "CODE" ? scopes.join() !== "code" : scopes.length === 0 || scopes.includes("code")) throw new Error("other scopes");
    return { made: "yes", id, key };
  } catch {
    // Says nothing about the error, because a schema error can have parts of the answer in it.
    console.error("classroom router: no clear answer about a new key");
    return { made: "unknown" };
  }
}

export type CreateResult = { ok: true; key: string; linked: boolean } | { ok: false; status: 404 | 409 | 502 | 503; message: string };

export async function createRouterKey(db: Db, router: Router | null, { actorId, userId, kind }: { actorId: string; userId: string; kind: KeyKind }, fetcher: typeof fetch = fetch): Promise<CreateResult> {
  if (!router) return { ok: false, status: 503, message: "Creating keys isn't set up yet." };
  const user = await db.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, status: true } });
  const refusal = refusalFor(user);
  if (refusal) return refusal;

  const made = await makeKey(router, kind, fetcher);
  if (made.made === "no") return { ok: false, status: 502, message: "The classroom router refused to make a key. Check its settings." };
  if (made.made === "unknown") return { ok: false, status: 502, message: "We couldn't tell if the key was made. Look for a new one in the table in a minute, before you try again." };

  // From here on there is a key, and nobody can see it a second time. So whatever goes wrong, they get it.
  let linked = false;
  try {
    await db.auditLog.create({ data: { actorId, action: "router_key.created", targetType: "user", targetId: userId, metadata: { routerId: made.id, kind } } });
    linked = (await linkKey(db, { actorId, routerId: made.id, kind, userId })).ok;
  } catch {
    console.error("router keys: a new key isn't linked to its fellow");
  }
  return { ok: true, key: made.key, linked };
}
