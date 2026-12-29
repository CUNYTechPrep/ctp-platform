// The sessions with a coding agent that a fellow added on the page of their entry, the way their
// browser keeps them: only the cleaned text they could look over, never what they
// pasted. The platform doesn't save them (docs/homework.md). No server code, so the
// page can use it.

import { hideSecrets, MAX_LOG_CHARS } from "./ai-log";
import type { Store } from "./kept-work";

const PREFIX = "ctp-log:";
/** For each account. The oldest one goes when there are more. */
export const MAX_SESSIONS = 10;
/** Since they last changed it. It may be a shared computer. */
export const SESSION_DAYS = 30;

export type Session = { key: string; text: string; /** When it was put in or last changed. */ at: string };

/** Everyone who signs in on this computer has their own, so they aren't shown each other's. */
export const sessionKeys = (userId: string) => `${PREFIX}${userId}:`;

export function readSession(key: string, stored: string | null): Session | null {
  try {
    const { text, at } = JSON.parse(stored ?? "null") as Record<string, unknown>;
    return typeof text === "string" && text.trim() !== "" && text.length <= MAX_LOG_CHARS && typeof at === "string" && !Number.isNaN(Date.parse(at)) ? { key, text, at } : null;
  } catch {
    return null;
  }
}

export const isTooOld = ({ at }: Pick<Session, "at">, now: Date) => now.getTime() - Date.parse(at) > SESSION_DAYS * 24 * 60 * 60 * 1_000;

const keysIn = (store: Store, start: string) => Array.from({ length: store.length }, (_, index) => store.key(index)).filter((key) => key !== null && key.startsWith(start)) as string[];
/** The newest first. */
const sessionsIn = (store: Store, start: string) => keysIn(store, start).flatMap((key) => readSession(key, store.getItem(key)) ?? []).sort((a, b) => b.at.localeCompare(a.at));

/** Deletes everyone's sessions that are too old, and any that can't be read. */
export function dropOldSessions(store: Store, now: Date) {
  for (const key of keysIn(store, PREFIX)) {
    const session = readSession(key, store.getItem(key));
    if (!session || isTooOld(session, now)) store.removeItem(key);
  }
}

/**
 * Keeps a session and gives its key, or null when the browser refuses. A new one never pushes out a chat or
 * anything else to make room. `key` is the one to write over, after they cut something from it. If that one was
 * deleted since, it stays deleted.
 */
export function keepSession(store: Store, userId: string, text: string, { key, now = new Date(), newId = () => crypto.randomUUID() }: { key?: string; now?: Date; newId?: () => string } = {}): string | null {
  const start = sessionKeys(userId);
  // Once more, because they may have typed something here.
  const safe = hideSecrets(text).slice(0, MAX_LOG_CHARS);
  try {
    if (key !== undefined && store.getItem(key) === null) return null;
    if (key !== undefined && !safe.trim()) {
      store.removeItem(key);
      return null;
    }
    dropOldSessions(store, now);
    // The same session again isn't a second one.
    const at = key ?? sessionsIn(store, start).find((session) => session.text === safe)?.key ?? `${start}${newId()}`;
    try {
      store.setItem(at, JSON.stringify({ text: safe, at: now.toISOString() }));
    } catch {
      // The older copy still has what they cut, so it can't stay.
      if (key !== undefined) store.removeItem(key);
      return null;
    }
    for (const old of sessionsIn(store, start).filter((session) => session.key !== at).slice(MAX_SESSIONS - 1)) store.removeItem(old.key);
    return at;
  } catch {
    return null;
  }
}

const isFull = (error: unknown) => error instanceof Error || error instanceof DOMException ? /quota/i.test(error.name) : false;

/**
 * Keeps a chat or work that isn't saved yet. When the storage is full, the oldest sessions make room for it, whoever
 * they belong to, because those can be pasted again. Throws when it still doesn't fit.
 */
export function setBeforeSessions(store: Store, key: string, value: string) {
  for (;;) {
    try {
      store.setItem(key, value);
      return;
    } catch (error) {
      const oldest = isFull(error) ? sessionsIn(store, PREFIX).at(-1) : undefined;
      if (!oldest) throw error;
      store.removeItem(oldest.key);
    }
  }
}
