// What an EPL partner is told about the use of the account they own. Everything is rounded, and
// kept back when too few fellows used it, here on the server, before anything goes to a page:
//
// - This month: the share of the monthly limit, rounded down to steps of 10%. It's worked out once a day
//   (UTC), for the days that are over, and stays the same until the next day, also when a limit changes.
// - The months before: whole dollars.
// - Either one only when at least FEWEST_FELLOWS fellows used the account in that month.
//
// The numbers come from the router's usage database. Everyone who used the account counts in the sums, also
// after they were removed. Server only.

import { z } from "zod";

import type { Db } from "../auth/store";
import { rolesOf } from "../roles";
import type { Router } from "./create-router-key";
import { ask, nextToKeys } from "./router-change";
import { logError } from "../observability/log";

export const FEWEST_FELLOWS = 5;
const MONTHS_BEFORE = 3;
const STEP = 10;

export type Share =
  | { state: "ok"; /** 0, 10, 20 and so on, up to 100. */ percent: number }
  /** Too few fellows used it so far. */
  | { state: "few" }
  /** There's no monthly limit to compare with. */
  | { state: "no-limit" }
  | { state: "unavailable" };
export type FinishedMonth = { /** Like 2027-02. */ month: string; /** Whole dollars. Null when too few fellows used it. */ dollars: number | null };

const DAY_MS = 24 * 60 * 60 * 1000;
/** Days and months are in UTC, like in the router. */
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

const usd = z.number().nonnegative();
// Only the usage database can filter by account. Another source would have what every account spent.
const reportSchema = z.object({ source: z.literal("d1"), since: z.iso.date().nullable(), more: z.literal(false).optional(), total: z.object({ est_usd: usd }), rows: z.array(z.object({ day: z.iso.date(), key_id: z.string(), est_usd: usd })) });
type Report = z.infer<typeof reportSchema>;

async function readReport(router: Router | null, backend: string, from: string, to: string, fetcher: typeof fetch): Promise<Report | null> {
  const address = nextToKeys(router, "usage");
  if (!router || !address) return null;
  try {
    const response = await ask(router, `${address}?${new URLSearchParams({ backend, by: "day,key", from, to, limit: "5000" })}`, 5_000, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`status ${response.status}`);
    }
    return reportSchema.parse(await response.json());
  } catch {
    logError("classroom router: no use of an account, because it didn't answer in time or not in its format");
    return null;
  }
}

/** How many fellows used it. A team's key counts for nobody, so a team and one fellow don't show what that fellow used. A day where it isn't clear who had a key counts for nobody. */
async function fellowsIn(db: Db, backend: string, { rows }: Report): Promise<number> {
  const used = rows.filter(({ est_usd }) => est_usd > 0);
  const routerId = { in: [...new Set(used.map(({ key_id }) => key_id))] };
  const [times, holders] = await Promise.all([
    db.backendKey.findMany({ where: { backend, routerId }, select: { routerId: true, userId: true, fellow: true, addedAt: true, removedAt: true } }),
    db.routerKey.findMany({ where: { routerId }, select: { routerId: true, user: { select: { id: true, role: true, extraRoles: true } } } }),
  ]);
  const fellows = new Set<string>();
  for (const { day, key_id } of used) {
    const ofKey = times.filter((time) => time.routerId === key_id);
    if (ofKey.length === 0) {
      // Set in the router itself, so we only know who has it now.
      const user = holders.find((holder) => holder.routerId === key_id)?.user;
      if (user && rolesOf(user).includes("FELLOW")) fellows.add(user.id);
      continue;
    }
    const then = ofKey.filter(({ addedAt, removedAt }) => dayOf(addedAt) <= day && (removedAt === null || dayOf(removedAt) >= day));
    const [one] = then;
    if (one?.userId && one.fellow && then.every(({ userId }) => userId === one.userId)) fellows.add(one.userId);
  }
  return fellows.size;
}

/** This month's share. The first look of a day works it out, and every other look that day gets the same. */
export async function loadShare(db: Db, router: Router | null, { backend, limit, now }: { backend: string; limit: number | null; now: Date }, fetcher: typeof fetch = fetch): Promise<Share> {
  if (limit === null) return { state: "no-limit" };
  const today = dayOf(now);
  const day = new Date(today);
  const kept = () => db.backendShare.findUnique({ where: { backend_day: { backend, day } }, select: { percent: true } });
  const shown = (row: { percent: number | null }): Share => (row.percent === null ? { state: "few" } : { state: "ok", percent: row.percent });
  const before = await kept();
  if (before) return shown(before);
  // On the 1st no day of the month is over yet.
  if (today.endsWith("-01")) return { state: "few" };
  const report = await readReport(router, backend, `${today.slice(0, 7)}-01`, dayOf(new Date(day.getTime() - DAY_MS)), fetcher);
  if (!report) return { state: "unavailable" };
  const spent = report.total.est_usd;
  const percent = (await fellowsIn(db, backend, report)) < FEWEST_FELLOWS ? null : spent >= limit ? 100 : Math.floor((spent / limit) * (100 / STEP)) * STEP;
  // Two looks at once: the first one counts for both.
  await db.backendShare.createMany({ data: [{ backend, day, percent }], skipDuplicates: true });
  return shown((await kept()) ?? { percent });
}

/** The months that are over, the newest first, without the ones that started before the day of `since`. Null without an answer. */
export async function loadMonths(db: Db, router: Router | null, { backend, since, now }: { backend: string; since: Date; now: Date }, fetcher: typeof fetch = fetch): Promise<FinishedMonth[] | null> {
  const months = await Promise.all(
    Array.from({ length: MONTHS_BEFORE }, async (_, index) => {
      const first = (back: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
      const from = dayOf(first(index + 1));
      if (from < dayOf(since)) return [];
      const to = dayOf(new Date(first(index).getTime() - DAY_MS));
      const report = await readReport(router, backend, from, to, fetcher);
      if (!report) return null;
      // The database has nothing from before its first day.
      if (report.since === null || report.since > to) return [];
      return [{ month: from.slice(0, 7), dollars: (await fellowsIn(db, backend, report)) < FEWEST_FELLOWS ? null : Math.round(report.total.est_usd) }];
    }),
  );
  return months.some((month) => month === null) ? null : months.flatMap((month) => month ?? []);
}
