// What would have gone out from your own computer: Slack posts and emails to people. Nothing real is ever sent
// there. The last ones are kept for an hour, and /api/dev/sent shows them.

import { localSignInOn, onThisComputer } from "./auth/local-sign-in";
import type { KeyValueStore } from "./auth/rate-limit";
import type { RuntimeEnv } from "./env";

export const SENT_KINDS = ["slack", "email"] as const;
export type SentKind = (typeof SENT_KINDS)[number];

const KEPT = 20;
const TTL_SECONDS = 60 * 60;
const keyOf = (kind: SentKind) => `dev-sent:${kind}`;

/** Nothing goes out for real, whatever the other settings are. */
export const isPractice = (env: RuntimeEnv): boolean => env.DEV_OUTBOX === "1" || localSignInOn(env);
/** True only on your own computer, or in your Codespace. A setting alone never keeps or shows what would have gone out. */
export const canShowSent = (env: RuntimeEnv): boolean => isPractice(env) && onThisComputer(env);

export async function readSent(store: KeyValueStore, kind: SentKind): Promise<object[]> {
  try {
    const kept: unknown = JSON.parse((await store.get(keyOf(kind))) ?? "[]");
    return Array.isArray(kept) ? kept : [];
  } catch {
    return [];
  }
}

/** Keeps one, newest first. */
export async function keepSent(store: KeyValueStore, kind: SentKind, message: object, now = new Date()): Promise<void> {
  const kept = await readSent(store, kind);
  await store.put(keyOf(kind), JSON.stringify([{ ...message, at: now.toISOString() }, ...kept].slice(0, KEPT)), TTL_SECONDS);
}
