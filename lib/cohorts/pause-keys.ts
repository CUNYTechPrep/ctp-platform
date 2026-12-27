// Pauses router keys for a drop or for finishing a cohort, and resumes them. The router has to say that each one is
// paused. The key remembers what paused it, so undoing that resumes the same ones. Server only.

import type { CodeUse } from "../ai/code-use";
import type { Router } from "../ai/create-router-key";
import { works } from "../ai/key-dates";
import { setKeyState, type PausedBy } from "../ai/stop-router-key";
import type { Db } from "../auth/store";

export type KeyTools = { router: Router | null; /** What the router says now, not a minute ago. */ readUse: () => Promise<CodeUse> };
/** `done` has the keys that this paused, also when it stopped halfway. */
export type Paused = { ok: true; done: string[] } | { ok: false; why: string; done: string[] };

/** Enough for a whole cohort, and gentle on the router. */
const AT_ONCE = 5;

export const pausedInWords = (keys: readonly string[]) => (keys.length === 0 ? "No key was paused." : `Paused already: ${keys.length === 1 ? "key" : "keys"} ${keys.join(", ")}.`);

/** The keys that work now, or don't show up in the router's list yet. One that somebody paused or turned off already stays as it is. */
export async function workingAmong({ router, readUse }: KeyTools, keys: readonly string[], now: Date): Promise<{ ok: true; keys: string[] } | { ok: false; why: string }> {
  const cant = (why: string) => ({ ok: false, why }) as const;
  if (keys.length === 0) return { ok: true, keys: [] };
  if (!router) return cant("They have router keys, and pausing keys isn't set up here yet.");
  const use = await readUse();
  if (use.state !== "ok") return cant("The classroom router didn't say which of their keys work. Try again in a minute.");
  const stopped = new Set([...use.keys, ...use.models].filter((key) => !works(key, now)).map(({ id }) => id));
  return { ok: true, keys: keys.filter((id) => !stopped.has(id)) };
}

/** Pauses keys that work now. */
export async function pauseKeys(db: Db, router: Router | null, { actorId, keys, pausedBy }: { actorId: string; keys: readonly string[]; pausedBy: PausedBy }, fetcher: typeof fetch = fetch): Promise<Paused> {
  const done: string[] = [];
  for (let from = 0; from < keys.length; from += AT_ONCE) {
    const some = await Promise.all(keys.slice(from, from + AT_ONCE).map(async (routerId) => ({ routerId, result: await setKeyState(db, router, { actorId, routerId, state: "paused", pausedBy }, fetcher) })));
    done.push(...some.filter(({ result }) => result.ok).map(({ routerId }) => routerId));
    // The router says 409 for a key that's off for good.
    const failed = some.find(({ result }) => !result.ok && (result.status !== 409 || result.platform || result.over));
    if (failed && !failed.result.ok) {
      const { routerId, result } = failed;
      const why = result.status === 404 ? `The classroom router doesn't have key ${routerId}. If it was deleted there, take it off them on the Keys page, under Tokens. Then try again.` : `The classroom router didn't confirm that key ${routerId} is paused. Try again in a minute.`;
      return { ok: false, why, done };
    }
  }
  return { ok: true, done };
}

/** How many of them work again. */
export async function resumeKeys(db: Db, router: Router | null, { actorId, keys }: { actorId: string; keys: readonly string[] }, fetcher: typeof fetch = fetch): Promise<number> {
  let resumed = 0;
  for (let from = 0; from < keys.length; from += AT_ONCE) {
    const some = await Promise.all(keys.slice(from, from + AT_ONCE).map((routerId) => setKeyState(db, router, { actorId, routerId, state: "active" }, fetcher)));
    resumed += some.filter(({ ok }) => ok).length;
  }
  return resumed;
}
