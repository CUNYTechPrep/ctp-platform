// Counts product events by day and name (docs/events.md), without who did them.

import type { Db } from "../auth/store";

export type EventCount = { day: string; name: string; count: number };

export async function readEventCounts(db: Db, days: number, now: Date): Promise<EventCount[]> {
  const first = new Date(now.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  // Prisma can't group by the day of a time.
  const rows = await db.$queryRaw<{ day: string; name: string; count: number }[]>`
    SELECT to_char("occurredAt", 'YYYY-MM-DD') AS day, name, COUNT(*)::int AS count
    FROM events WHERE "occurredAt" >= ${new Date(`${first}T00:00:00Z`)} AND "occurredAt" <= ${now}
    GROUP BY 1, 2 ORDER BY 1, 2`;
  return rows;
}
