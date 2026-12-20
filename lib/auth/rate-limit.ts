// Rate limiting for magic-link requests, backed by a key-value store. In the
// Worker the store is the AUTH_KV binding. Tests and Node contexts use an
// in-memory store. KV is eventually consistent, so limits are approximate
// across regions. That is acceptable for abuse control.

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
  /**
   * Optional atomic check-and-count. Only a store whose operations cannot
   * interleave (the in-memory store) implements it. Other stores use get then put.
   */
  consume?(key: string, rule: RateRule): RateDecision;
}

export type RateRule = { max: number; windowSeconds: number };

export type RateDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

const DEFAULT_MAX_MEMORY_ENTRIES = 10_000;

/**
 * In-memory store with TTLs. Per process; used for tests and when no KV binding
 * exists. Size is capped: when full, expired entries are dropped first, then the
 * oldest, so a stream of distinct keys cannot grow the map without bound.
 */
export function createMemoryStore(
  now: () => number = () => Date.now(),
  options: { maxEntries?: number } = {},
): KeyValueStore {
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_MEMORY_ENTRIES;
  const entries = new Map<string, { value: string; expiresAt: number }>();

  function evictIfFull() {
    if (entries.size < maxEntries) return;
    const t = now();
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= t) entries.delete(key);
    }
    while (entries.size >= maxEntries) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  }

  function live(key: string): string | null {
    const entry = entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now()) {
      entries.delete(key);
      return null;
    }
    return entry.value;
  }

  function write(key: string, value: string, ttlSeconds: number) {
    entries.delete(key); // re-insert so Map order reflects the latest write
    evictIfFull();
    entries.set(key, { value, expiresAt: now() + ttlSeconds * 1000 });
  }

  return {
    async get(key) {
      return live(key);
    },
    async put(key, value, ttlSeconds) {
      write(key, value, ttlSeconds);
    },
    // No await between the read and the write, so concurrent requests cannot both
    // see the same count and both be admitted.
    consume(key, rule) {
      const decision = decideCount(live(key), rule);
      if (!decision.allowed) return refused(rule);
      write(key, decision.next, rule.windowSeconds);
      return { allowed: true };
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
/**
 * Retry hint when the store fails. KV throttles writes to about one per key per
 * second, so a short wait is enough for a legitimate retry.
 */
const STORE_ERROR_RETRY_SECONDS = 1;

export async function consumeRateLimit(store: KeyValueStore, key: string, rule: RateRule): Promise<RateDecision> {
  if (store.consume) return store.consume(key, rule);
  // If the counter cannot be read or written, the request cannot be counted, so refuse it.
  // Admitting it would let a throttled key stop counting entirely.
  try {
    const decision = decideCount(await store.get(key), rule);
    if (!decision.allowed) return refused(rule);
    await store.put(key, decision.next, rule.windowSeconds);
    return { allowed: true };
  } catch {
    return { allowed: false, retryAfterSeconds: STORE_ERROR_RETRY_SECONDS };
  }
}

function refused(rule: RateRule): RateDecision {
  return { allowed: false, retryAfterSeconds: rule.windowSeconds };
}

/** The count decision for a stored value: refused at the limit, otherwise the next value to store. */
function decideCount(raw: string | null, rule: RateRule): { allowed: true; next: string } | { allowed: false } {
  const count = raw === null ? 0 : Number.parseInt(raw, 10);
  if (Number.isFinite(count) && count >= rule.max) return { allowed: false };
  return { allowed: true, next: String((Number.isFinite(count) ? count : 0) + 1) };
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
