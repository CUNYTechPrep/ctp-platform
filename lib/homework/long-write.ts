/**
 * For a transaction that saves a whole file, with a few queries for each person
 * or problem in it. Prisma stops one after 5 seconds, which a full cohort goes
 * past from a laptop, where every query takes the trip to Neon and back.
 */
export const LONG_WRITE = { maxWait: 10_000, timeout: 60_000 };
