// Pauses, resumes or turns off a key in CTP's classroom router (docs/ai.md). It works on
// every key the router has, also one that no account here is linked to. Nothing is deleted:
// the key stays in the router's list, and `router_keys` still says whose it is.
// Server only. The route checks that it's staff.

import { z } from "zod";

import type { Db } from "../auth/store";
import { isDroppedOut } from "../cohorts/dropped";
import { recordBackendOf } from "./backend-keys";
import type { Router } from "./create-router-key";
import { PLATFORM_KEY, platformKeyOf } from "./platform-key";
import { tooMuch, type Refused } from "./router-change";
import { refusalFor, routerIdSchema } from "./router-keys";
import { writeAudit } from "../admin/write-audit";
import { auditNoteSchema } from "../admin/audit-note";
import { logError, rowId } from "../observability/log";

const TIMEOUT_MS = 10_000;

const ACTIONS = { active: "router_key.resumed", paused: "router_key.paused", off: "router_key.turned_off" } as const;

const NOT_WRITTEN = {
  active: "We couldn't write this down, so the key is still paused. Try again in a moment.",
  paused: "We couldn't write this down, so the key still works. Try again in a moment.",
  off: "We couldn't write this down, so the key is not turned off and may still work. Try again now. If it can't wait, someone with the router's admin token can turn it off there.",
} as const;

export const keyStateSchema = z.object({ routerId: routerIdSchema, state: z.enum(["active", "paused", "off"]), note: auditNoteSchema });
type Asked = z.infer<typeof keyStateSchema>;
/** With `over` a 409 is about the money, and with `platform` about the platform's own key. Any other is a key that's off for good. */
/** What a key is paused for, so that undoing it resumes the same ones. */
export type PausedBy = "drop" | { cohortId: string };
export type StateResult = { ok: true } | Refused;

export async function setKeyState(db: Db, router: Router | null, { actorId, routerId, state, note, pausedBy }: { actorId: string; /** Only for a drop and for finishing a cohort (lib/cohorts/pause-keys.ts). */ pausedBy?: PausedBy } & Asked, fetcher: typeof fetch = fetch): Promise<StateResult> {
  if (!router) return { ok: false, status: 503, message: "Pausing keys isn't set up yet." };
  if (state !== "active" && (await platformKeyOf(db)) === routerId) return PLATFORM_KEY;
  if (state === "active") {
    const holder = await db.routerKey.findUnique({ where: { routerId }, select: { userId: true } });
    // Staff, a TA or a fellow of another cohort can still have one.
    const refusal = holder?.userId && (await isDroppedOut(db, holder.userId)) ? await refusalFor(db, holder.userId) : null;
    if (refusal) return { ok: false, status: 409, message: refusal.message };
  }
  // Written down before the router is asked, so there's no change without a record of who asked for it.
  // What came of it is a second entry. Without one, the answer was unclear or couldn't be written down.
  const write = (action: string, more: { asked?: string } = {}) => writeAudit(db, { actorId, action, targetType: "router_key", targetId: routerId, metadata: { routerId, state, ...more }, ...(more.asked ? {} : { note }) });
  let asked: string;
  try {
    asked = (await write("router_key.change_asked")).id;
  } catch {
    logError("classroom router: a key's state wasn't sent, because the change couldn't be written down");
    return { ok: false, status: 503, message: NOT_WRITTEN[state] };
  }
  const record = async (action: string) => {
    try {
      await write(action, { asked });
    } catch {
      logError("classroom router: a change of a key's state couldn't be written down", { auditEntry: rowId(asked) });
    }
  };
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
      const over = response.status === 409 ? await tooMuch(response) : null;
      await response.body?.cancel().catch(() => {});
      logError("classroom router: a key's state didn't change", { status: response.status });
      if (response.status < 500) await record("router_key.change_refused");
      if (over) return over;
      if (response.status === 404) return { ok: false, status: 404, message: "The classroom router doesn't have that key." };
      if (response.status === 409) return { ok: false, status: 409, message: "That key was turned off for good. They need a new one." };
      if (response.status < 500) return { ok: false, status: 502, message: "The classroom router refused. Check its settings." };
      throw new Error("no clear answer");
    }
    z.object({ id: z.literal(routerId), state: z.literal(state) }).parse(await response.json());
  } catch {
    logError("classroom router: no clear answer about a key's state");
    return { ok: false, status: 502, message: "We couldn't tell if that worked. Look at the key in the table in a minute, before you try again." };
  }
  await record(ACTIONS[state]);
  await db.routerKey.updateMany({ where: { routerId }, data: { pausedByDrop: state === "paused" && pausedBy === "drop", pausedByCohortId: state === "paused" && typeof pausedBy === "object" ? pausedBy.cohortId : null } }).catch(() => logError("router keys: we couldn't write down what paused a key"));
  if (state === "off") {
    // Its owner doesn't see someone as using their account anymore.
    await recordBackendOf(db, routerId, null).catch(() => logError("router backends: a key is off, but our record of its account still says it's used"));
  }
  return { ok: true };
}
