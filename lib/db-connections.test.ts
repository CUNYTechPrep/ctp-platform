// How many connections a client really opens, against the local Postgres
// (DATABASE_URL). A whole class on the site at once depends on it (lib/db.ts).
import "dotenv/config";
import { describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma-node/client";
import { CONNECTIONS_PER_REQUEST, createAdapter } from "./db";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the connection tests (see .env)");

/** The Postgres processes that answer five queries sent at the same time. Each connection has its own. */
async function connectionsFor(max: number | undefined): Promise<number> {
  const db = new PrismaClient({ adapter: createAdapter(DATABASE_URL!, { max }) });
  try {
    const answers = await Promise.all(Array.from({ length: 5 }, () => db.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid, pg_sleep(0.05)::text`));
    return new Set(answers.map(([row]) => row!.pid)).size;
  } finally {
    await db.$disconnect();
  }
}

describe("createAdapter", () => {
  it("keeps a request to one connection, however many queries it sends at once", async () => {
    expect(CONNECTIONS_PER_REQUEST).toBe(1);
    expect(await connectionsFor(CONNECTIONS_PER_REQUEST)).toBe(1);
  });

  it("lets a script have more", async () => {
    expect(await connectionsFor(undefined)).toBeGreaterThan(1);
  });
});
