// Runtime environment. In the Worker (vinext dev, built Worker, wrangler dev)
// this is the `env` object from cloudflare:workers, which holds bindings and
// .dev.vars values. In Node (tests, scripts) that module does not exist, so we
// fall back to process.env (filled from .env by dotenv).

import { forThisRequest } from "./staging/samples";

export type RuntimeEnv = Record<string, unknown>;

/** On staging, a made-up person gets settings of their own (lib/staging/samples.ts). */
export const readRuntimeEnv = async (): Promise<RuntimeEnv> => forThisRequest(await readAll());

async function readAll(): Promise<RuntimeEnv> {
  try {
    const workers: { env?: unknown } = await import("cloudflare:workers");
    if (workers.env && typeof workers.env === "object") {
      return workers.env as RuntimeEnv;
    }
  } catch {
    // Not running under workerd.
  }
  return typeof process !== "undefined" ? (process.env as RuntimeEnv) : {};
}

/** Returns a string variable, or undefined when it is missing, not a string, or blank. */
export function stringVar(env: RuntimeEnv, name: string): string | undefined {
  const value = env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}
