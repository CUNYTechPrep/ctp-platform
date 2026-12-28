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
// One connection per client: the drivers open up to ten, one for each query that
// runs at the same time. A class of 22 opening one page then ran Postgres out of
// connections, and some of them got an error page. With one, the queries of a
// request take turns. So inside db.$transaction(async (tx) => ...), use tx and
// never db: a db query there waits for the connection the transaction holds,
// until the transaction times out.
//
// Reading DATABASE_URL: in the Worker (vinext dev, built Worker and wrangler
// dev), `env` from `cloudflare:workers` holds bindings and .dev.vars values.
// In Node (seed script, tests) that module does not exist, so the import fails
// and we fall back to process.env (filled from .env by dotenv).
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { PROTECTED_FIELDS } from "../generated/protected-fields";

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
 * `max` is how many connections it may open. Without it, the driver's ten: fine
 * for a script or a test, which is the only one of its kind.
 */
export function createAdapter(databaseUrl: string, { max }: { max?: number } = {}) {
  const config = { connectionString: databaseUrl, ...(max === undefined ? {} : { max }) };
  return pickAdapterKind(databaseUrl) === "neon" ? new PrismaNeon(config) : new PrismaPg(config);
}

/** The Worker has a client for every request, so this times the people on the site is what Postgres has to take. */
export const CONNECTIONS_PER_REQUEST = 1;

/**
 * Builds a Worker-runtime Prisma client on the adapter for this URL. Callers own its lifetime (see withDb).
 * What a query gives back never has the fields marked `@protected` in the schema, like an email, unless it names
 * them: `select: { email: true }` or `omit: { email: false }`. Raw SQL is the one way that doesn't know about it.
 */
export function createPrismaClient(databaseUrl: string) {
  return new PrismaClient({ adapter: createAdapter(databaseUrl, { max: CONNECTIONS_PER_REQUEST }), omit: PROTECTED_FIELDS });
}

/** The client that everything gets. Its types leave out the same fields. */
export type Db = ReturnType<typeof createPrismaClient>;
/** The same inside `db.$transaction(async (tx) => ...)`. Use this one and not Prisma.TransactionClient, which still has every field. */
export type Tx = Omit<Db, "$connect" | "$disconnect" | "$on" | "$use" | "$extends" | "$transaction">;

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
export async function withDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const db = createPrismaClient(await resolveDatabaseUrl());
  try {
    return await fn(db);
  } finally {
    await db.$disconnect();
  }
}
