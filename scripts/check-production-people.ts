// Stops a production deploy when the database has the seed's made-up people in
// it. The seed never runs on production, so they mean that DATABASE_URL is
// staging's, or that somebody seeded production. See docs/deploys.md.
//
//   pnpm db:check-production

import "dotenv/config";

import { PrismaClient } from "../generated/prisma-node/client";
import { createAdapter } from "../lib/db";
import { hasSeededPeople } from "../lib/dev-data/seed-guard";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set.");

const db = new PrismaClient({ adapter: createAdapter(databaseUrl) });
const people = await db.user.findMany({ select: { email: true } }).finally(() => db.$disconnect());
if (hasSeededPeople(people.map(({ email }) => email))) {
  console.error("This database has the seed's made-up people in it, so it isn't production's, or it was seeded by mistake. Check DATABASE_URL in the production environment (docs/deploys.md).");
  process.exitCode = 1;
} else console.log("No made-up people in this database.");
