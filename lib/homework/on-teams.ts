// Since when people are on a team now, for required.ts. Server only.

import type { Db } from "../auth/store";
import type { HomeworkPlace } from "./access";
import { sinceWhen, whatCounts, type OnTeam } from "./required";
import type { ClassDate } from "./weeks";

type Reads = Pick<Db, "teamMember">;
type Place = Pick<HomeworkPlace, "semesterId" | "track">;

/** Someone who's on no team isn't in it. One question for all of them, so ask once for a page. */
export async function onTeams(db: Reads, { semesterId, track }: Place, userIds: readonly string[]): Promise<ReadonlyMap<string, OnTeam>> {
  if (userIds.length === 0) return new Map();
  const stays = await db.teamMember.findMany({ where: { userId: { in: [...userIds] }, team: { semesterId, track } }, select: { userId: true, joinedAt: true, leftAt: true, team: { select: { noProject: true } } } });
  // Prisma reads the team a moment after the stay, so one that was just deleted is missing.
  const there = stays.filter(({ team }) => team !== null);
  return new Map(
    [...new Set(there.map(({ userId }) => userId))].flatMap((userId) => {
      const theirs = there.filter((stay) => stay.userId === userId);
      const any = sinceWhen(theirs);
      return any ? [[userId, { any, noProject: sinceWhen(theirs.filter(({ team }) => team.noProject)) }] as const] : [];
    }),
  );
}

/** What counts for one person and one item. It only asks for homework that depends on a team. */
export async function whatCountsFor(db: Reads, place: Place, userId: string, item: Parameters<typeof whatCounts>[0] & { classes: ClassDate[] }): Promise<ReturnType<typeof whatCounts>> {
  return whatCounts(item, item.interviewPrep || item.tour === "TEAM" ? (await onTeams(db, place, [userId])).get(userId) : undefined);
}
