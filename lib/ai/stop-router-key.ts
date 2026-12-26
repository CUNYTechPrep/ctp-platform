// Pauses, resumes or turns off a key in CTP's classroom router (docs/ai.md). It works on
// every key the router has, also one that no account here is linked to. Nothing is deleted:
// the key stays in the router's list, and `router_keys` still says whose it is.
// Server only. The route checks that it's staff.

import { z } from "zod";

import type { Db } from "../auth/store";
import type { Router } from "./create-router-key";
import { routerIdSchema } from "./router-keys";

const TIMEOUT_MS = 10_000;

const ACTIONS = { active: "router_key.resumed", paused: "router_key.paused", off: "router_key.turned_off" } as const;

export const keyStateSchema = z.object({ routerId: routerIdSchema, state: z.enum(["active", "paused", "off"]) });
type Asked = z.infer<typeof keyStateSchema>;
export type StateResult = { ok: true } | { ok: false; status: 404 | 409 | 502 | 503; message: string };

export async function setKeyState(db: Db, router: Router | null, { actorId, routerId, state }: { actorId: string } & Asked, fetcher: typeof fetch = fetch): Promise<StateResult> {
  if (!router) return { ok: false, status: 503, message: "Pausing keys isn't set up yet." };
  try {
    const response = await fetcher(`${router.url.replace(/\/+$/, "")}/${encodeURIComponent(routerId)}/state`, {
      method: "POST",
      headers: { authorization: `Bearer ${router.token}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ state }),
      // A redirect could take the token to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      console.error(`classroom router: a key's state didn't change, status ${response.status}`);
      if (response.status === 404) return { ok: false, status: 404, message: "The classroom router doesn't have that key." };
      if (response.status === 409) return { ok: false, status: 409, message: "That key was turned off for good. They need a new one." };
      if (response.status < 500) return { ok: false, status: 502, message: "The classroom router refused. Check its settings." };
      throw new Error("no clear answer");
    }
    z.object({ id: z.literal(routerId), state: z.literal(state) }).parse(await response.json());
  } catch {
    console.error("classroom router: no clear answer about a key's state");
    return { ok: false, status: 502, message: "We couldn't tell if that worked. Look at the key in the table in a minute, before you try again." };
  }
  await db.auditLog.create({ data: { actorId, action: ACTIONS[state], targetType: "router_key", targetId: routerId, metadata: { routerId } } });
  return { ok: true };
}
