import type { Prisma } from "../../generated/prisma/client";

/**
 * For a transaction that saves a whole file, with a few queries for each person
 * or problem in it. Prisma stops one after 5 seconds, which a full cohort goes
 * past from a laptop, where every query takes the trip to Neon and back.
 */
export const LONG_WRITE = { maxWait: 10_000, timeout: 60_000 };

/**
 * One import or publish at a time for a cohort. NO KEY, so that someone who joins the
 * cohort meanwhile doesn't wait: their new row only needs the cohort to be there.
 */
export const lockCohort = (tx: Pick<Prisma.TransactionClient, "$executeRaw">, id: string) => tx.$executeRaw`SELECT 1 FROM "cohorts" WHERE "id" = ${id} FOR NO KEY UPDATE`;
