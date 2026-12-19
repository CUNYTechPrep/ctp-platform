// Prisma CLI configuration (Prisma 7). Used by `prisma migrate`, `prisma db seed`
// and `prisma generate`. The app itself does not read this file: it passes
// DATABASE_URL to a driver adapter in lib/db.ts.
//
// Prisma 7 does not load .env files by itself, so load them here.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  // Optional so `prisma generate` works on a fresh clone with no .env.
  // Migration commands fail with a clear message when it is missing.
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
