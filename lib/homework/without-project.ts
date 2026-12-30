// Who is on a team without a project now, for required.ts. Server only.

import type { Db } from "../auth/store";
import type { HomeworkPlace } from "./access";
import { sinceWhen, whatCounts } from "./required";

type Reads = Pick<Db, "teamMember">;
type Place = Pick<HomeworkPlace, "semesterId" | "track">;

/** Since when each of these people is on one. Someone who isn't isn't in it. One question for all of them, so ask once for a page. */
export async function withoutProject(db: Reads, { semesterId, track }: Place, userIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
  if (userIds.length === 0) return new Map();
  const stays = await db.teamMember.findMany({ where: { userId: { in: [...userIds] }, team: { semesterId, track, noProject: true } }, select: { userId: true, joinedAt: true, leftAt: true } });
  return new Map(
    [...new Set(stays.map(({ userId }) => userId))].flatMap((userId) => {
      const since = sinceWhen(stays.filter((stay) => stay.userId === userId));
      return since ? [[userId, since] as const] : [];
    }),
  );
}

/** What counts for one person and one item. It only asks for an Interview Prep Task. */
export async function whatCountsFor(db: Reads, place: Place, userId: string, item: { interviewPrep: boolean; due: Date | null }): Promise<ReturnType<typeof whatCounts>> {
  return whatCounts(item, item.interviewPrep ? ((await withoutProject(db, place, [userId])).get(userId) ?? null) : null);
}
