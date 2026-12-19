// Rate limiting for magic-link requests, backed by a key-value store. In the
// Worker the store is the AUTH_KV binding. Tests and Node contexts use an
// in-memory store. KV is eventually consistent, so limits are approximate
// across regions. That is acceptable for abuse control.

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
}

export type RateRule = { max: number; windowSeconds: number };

export type RateDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/** In-memory store with TTLs. Per process; used for tests and when no KV binding exists. */
export function createMemoryStore(now: () => number = () => Date.now()): KeyValueStore {
  const entries = new Map<string, { value: string; expiresAt: number }>();
  return {
    async get(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= now()) {
        entries.delete(key);
        return null;
      }
      return entry.value;
    },
    async put(key, value, ttlSeconds) {
      entries.set(key, { value, expiresAt: now() + ttlSeconds * 1000 });
    },
  };
}

/** Adapts a Workers KV namespace. KV requires expirationTtl of at least 60 seconds. */
export function createKvStore(kv: KVNamespace): KeyValueStore {
  return {
    get: (key) => kv.get(key),
    put: (key, value, ttlSeconds) => kv.put(key, value, { expirationTtl: Math.max(60, ttlSeconds) }),
  };
}

/**
 * Fixed-window-style counter. Each allowed request stores count+1 with a TTL of
 * the window, so the window runs from the last counted request. A refused
 * request is not counted, so the TTL is not extended by abuse.
 */
export async function consumeRateLimit(store: KeyValueStore, key: string, rule: RateRule): Promise<RateDecision> {
  const raw = await store.get(key);
  const count = raw === null ? 0 : Number.parseInt(raw, 10);
  if (Number.isFinite(count) && count >= rule.max) {
    return { allowed: false, retryAfterSeconds: rule.windowSeconds };
  }
  await store.put(key, String((Number.isFinite(count) ? count : 0) + 1), rule.windowSeconds);
  return { allowed: true };
}

/** SHA-256 hex digest, so emails and IPs are not stored in KV key names. */
export async function hashKeyPart(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const MAGIC_LINK_EMAIL_RULE: RateRule = { max: 5, windowSeconds: 15 * 60 };
/** Per client IP. Generous because demo-night visitors share one venue network. */
export const MAGIC_LINK_IP_RULE: RateRule = { max: 30, windowSeconds: 15 * 60 };

/** Used when no KV binding is present. Per isolate, so it is weaker than KV. */
let fallbackStore: KeyValueStore | null = null;
export function fallbackRateStore(): KeyValueStore {
  fallbackStore ??= createMemoryStore();
  return fallbackStore;
}
