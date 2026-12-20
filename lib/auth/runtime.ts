// Per-request auth runtime for route handlers and server components. Reads the
// env, validates the auth config, and runs fn with a Better Auth instance bound
// to one withDb() client. The client is disconnected when fn returns.

import { withDb } from "../db";
import { readRuntimeEnv, type RuntimeEnv } from "../env";
import { readAuthConfig } from "./config";
import { createAuth, type AuthInstance } from "./create-auth";
import { createKvStore, type KeyValueStore } from "./rate-limit";

let warnedNoKv = false;

/** The AUTH_KV binding as a store, or null when the binding is absent (Node tests). */
export function kvFromEnv(env: RuntimeEnv): KeyValueStore | null {
  const binding = env.AUTH_KV;
  if (binding && typeof binding === "object") {
    return createKvStore(binding as KVNamespace);
  }
  if (!warnedNoKv) {
    warnedNoKv = true;
    console.warn("auth: AUTH_KV is not bound; magic-link rate limits use memory for this isolate only");
  }
  return null;
}

export async function withAuth<T>(fn: (auth: AuthInstance) => Promise<T>): Promise<T> {
  const env = await readRuntimeEnv();
  const config = readAuthConfig(env);
  const kv = kvFromEnv(env);
  return withDb((db) => fn(createAuth({ db, config, kv })));
}
