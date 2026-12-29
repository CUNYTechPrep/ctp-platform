// Per-request auth runtime for route handlers and server components. Reads the
// env, validates the auth config, and runs fn with a Better Auth instance bound
// to one withDb() client. The client is disconnected when fn returns.

import { withDb } from "../db";
import { readRuntimeEnv, type RuntimeEnv } from "../env";
import { readAuthConfig, type AuthConfig } from "./config";
import { createAuth, type AuthInstance } from "./create-auth";
import { localSignInOn } from "./local-sign-in";
import { createKvStore, type KeyValueStore } from "./rate-limit";
import type { Db } from "./store";
import { logError } from "../observability/log";
import { isSample, SAMPLE_HOURS } from "../staging/samples";

let warnedNoKv = false;

/** The AUTH_KV binding as a store, or null when the binding is absent (Node tests). */
export function kvFromEnv(env: RuntimeEnv): KeyValueStore | null {
  const binding = env.AUTH_KV;
  if (binding && typeof binding === "object") {
    return createKvStore(binding as KVNamespace);
  }
  if (!warnedNoKv) {
    warnedNoKv = true;
    logError("auth.limits.no_store");
  }
  return null;
}

/**
 * Runs fn with a Better Auth instance and the same database client, so a route
 * or page makes one client per request (see lib/db.ts). The third argument is
 * for routes that send email or read invitation links themselves.
 */
export async function withAuth<T>(
  fn: (auth: AuthInstance, db: Db, runtime: { config: AuthConfig; kv: KeyValueStore | null }) => Promise<T>,
): Promise<T> {
  const env = await readRuntimeEnv();
  const config = readAuthConfig(env);
  const kv = kvFromEnv(env);
  return withDb((db) => fn(createAuth({ db, config, kv, openedAtAnyAddress: localSignInOn(env), ...(isSample(env) ? { endsAfterHours: SAMPLE_HOURS } : {}) }), db, { config, kv }));
}
