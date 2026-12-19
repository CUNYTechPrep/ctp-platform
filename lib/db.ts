// Database access for the platform: Prisma 7 with a driver adapter.
//
// Adapter choice (pickAdapterKind):
// - Neon hosts (*.neon.tech) use @prisma/adapter-neon over WebSocket. Neon's
//   serverless driver works inside Workers.
// - Anything else (local Postgres, for example localhost) uses @prisma/adapter-pg.
//
// Per-request rule for Workers: never share a Prisma client or pool across
// requests. Workers can run several requests in one isolate, and a pool
// created in one request may hold sockets that another request cannot use.
// Use withDb() in each route or action: it creates a client for that call and
// disconnects it in finally. Create at most one client per request. Pass the
// same db down the call chain instead of calling withDb again.
//
// Reading DATABASE_URL: in the Worker (vinext dev, built Worker and wrangler
// dev), `env` from `cloudflare:workers` holds bindings and .dev.vars values.
// In Node (seed script, tests) that module does not exist, so the import fails
// and we fall back to process.env (filled from .env by dotenv).
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

export type AdapterKind = "neon" | "pg";

/** Picks the driver adapter from the connection URL's host. Pure, so it can be unit tested. */
export function pickAdapterKind(databaseUrl: string): AdapterKind {
  let host: string;
  try {
    host = new URL(databaseUrl).hostname.toLowerCase();
  } catch {
    throw new Error("DATABASE_URL is not a valid URL");
  }
  return host === "neon.tech" || host.endsWith(".neon.tech") ? "neon" : "pg";
}

/**
 * Driver adapter for this URL. Exported so Node scripts (prisma/seed.ts) can
 * build a client from the Node-runtime generated code and the same adapter choice.
 */
export function createAdapter(databaseUrl: string) {
  return pickAdapterKind(databaseUrl) === "neon"
    ? new PrismaNeon({ connectionString: databaseUrl })
    : new PrismaPg(databaseUrl);
}

/** Builds a Worker-runtime Prisma client on the adapter for this URL. Callers own its lifetime (see withDb). */
export function createPrismaClient(databaseUrl: string): PrismaClient {
  return new PrismaClient({ adapter: createAdapter(databaseUrl) });
}

/** Returns DATABASE_URL from the Worker env when running in workerd, else from process.env. */
export async function resolveDatabaseUrl(): Promise<string> {
  let fromWorker: unknown;
  try {
    const workers: { env?: unknown } = await import("cloudflare:workers");
    fromWorker = (workers.env as Record<string, unknown> | undefined)?.DATABASE_URL;
  } catch {
    // Not running under workerd (Node scripts and tests).
  }
  const url =
    typeof fromWorker === "string" && fromWorker !== ""
      ? fromWorker
      : typeof process !== "undefined"
        ? process.env.DATABASE_URL
        : undefined;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  return url;
}

/**
 * Runs fn with a client for this call only, then disconnects it. This is the
 * supported way to use the database from server code.
 */
export async function withDb<T>(fn: (db: PrismaClient) => Promise<T>): Promise<T> {
  const db = createPrismaClient(await resolveDatabaseUrl());
  try {
    return await fn(db);
  } finally {
    await db.$disconnect();
  }
}
