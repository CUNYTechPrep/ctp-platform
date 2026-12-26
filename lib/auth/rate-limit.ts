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

/** `busy` when the counter could not be saved, so the request was refused without being over a limit. */
export type RateDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number; busy?: true };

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
      const decision = decideCount(live(key), rule, now());
      if (!decision.allowed) return decision;
      write(key, decision.next, decision.ttlSeconds);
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
 * Retry hint when the store fails. KV throttles writes to about one per key per
 * second, so a short wait is enough for a legitimate retry.
 */
const STORE_ERROR_RETRY_SECONDS = 1;

/** Waits before each new try at a store that failed. Many people at one venue share a key, and KV refuses the second write in a second. */
const STORE_RETRY_WAITS_MS = [1_100, 1_700];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Fixed window: it starts with the first counted request and ends windowSeconds
 * later, however many come in between. A refused request is not counted.
 */
export async function consumeRateLimit(
  store: KeyValueStore,
  key: string,
  rule: RateRule,
  { now = Date.now, wait = sleep }: { now?: () => number; wait?: (ms: number) => Promise<void> } = {},
): Promise<RateDecision> {
  if (store.consume) return store.consume(key, rule);
  for (let attempt = 0; ; attempt += 1) {
    try {
      const decision = decideCount(await store.get(key), rule, now());
      if (!decision.allowed) return decision;
      await store.put(key, decision.next, decision.ttlSeconds);
      return { allowed: true };
    } catch {
      // If the counter cannot be read or written, the request cannot be counted, so refuse it.
      // Admitting it would let a throttled key stop counting entirely.
      const pause = STORE_RETRY_WAITS_MS[attempt];
      if (pause === undefined) return { allowed: false, retryAfterSeconds: STORE_ERROR_RETRY_SECONDS, busy: true };
      await wait(pause);
    }
  }
}

/** The decision for a stored value, "count:when the window ends". Refused at the limit, otherwise the next value to store and for how long. */
function decideCount(raw: string | null, rule: RateRule, now: number): { allowed: true; next: string; ttlSeconds: number } | { allowed: false; retryAfterSeconds: number } {
  const [count, endsAt] = (raw ?? "").split(":").map(Number);
  // The end is in the value too, because KV keeps nothing for less than a minute. A value from before it was there starts a new window.
  const open = Number.isFinite(count) && Number.isFinite(endsAt) && endsAt! > now;
  const [used, end] = open ? [count!, endsAt!] : [0, now + rule.windowSeconds * 1000];
  const left = Math.ceil((end - now) / 1000);
  if (used >= rule.max) return { allowed: false, retryAfterSeconds: left };
  return { allowed: true, next: `${used + 1}:${end}`, ttlSeconds: left };
}

/**
 * The network that an address belongs to. That's the address itself for IPv4. With IPv6
 * each device gets addresses of its own and changes them, so its /64 counts as one.
 */
export function networkOf(ip: string): string {
  if (!ip.includes(":")) return ip;
  const inside = /^::ffff:(\d+(?:\.\d+){3})$/i.exec(ip)?.[1];
  if (inside) return inside;
  const [before = "", after] = ip.split("::");
  const head = before.split(":").filter(Boolean);
  const tail = (after ?? "").split(":").filter(Boolean);
  const zeros = after === undefined ? 0 : Math.max(0, 8 - head.length - tail.length);
  const groups = [...head, ...Array<string>(zeros).fill("0"), ...tail];
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":")}::/64`;
}

/** SHA-256 hex digest, so emails and IPs are not stored in KV key names. */
export async function hashKeyPart(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const MAGIC_LINK_EMAIL_RULE: RateRule = { max: 5, windowSeconds: 15 * 60 };
/** Per client network (networkOf). Generous because everyone at demo night shares one venue network, and they all sign in when the doors open. */
export const MAGIC_LINK_IP_RULE: RateRule = { max: 300, windowSeconds: 15 * 60 };

/** Used when no KV binding is present. Per isolate, so it is weaker than KV. */
let fallbackStore: KeyValueStore | null = null;
export function fallbackRateStore(): KeyValueStore {
  fallbackStore ??= createMemoryStore();
  return fallbackStore;
}
