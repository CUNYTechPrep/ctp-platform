// Whether one piece of homework is required of one person. This is the only place that decides it, so a page can't count
// something as late or missing that another page calls optional. Pure.
//
// Everything is, except an Interview Prep Task (`interviewPrep` on the item). That's required while someone is on a team
// without a project (`teams.noProject`), and optional for everyone else. The team tour is required once they're on any
// team, with a due date of its own. Who's on one is in on-teams.ts.

import type { TourName } from "../tours/steps";
import type { ClassDate } from "./weeks";

/** The due date is the section's. Null is for homework without one. */
type Item = { interviewPrep: boolean; tour: TourName | null; due: Date | null; /** Of their section. */ classes: readonly ClassDate[] };
/** Since when someone is on a team, and on one without a project. */
export type OnTeam = { any: Date; noProject: Date | null };

const DAY = 24 * 60 * 60 * 1000;
/** Whoever joins a team less than this before a class has until the class after it. */
const TIME_FOR_THE_TOUR = 3 * DAY;

/** The first class that isn't before the item's own due date and leaves enough time. Null without one, so it's never late then. */
const tourDue = ({ due, classes }: Item, since: Date): Date | null =>
  due && (classes.map(({ startsAt }) => startsAt).filter((at) => at >= due && at.getTime() - since.getTime() >= TIME_FOR_THE_TOUR).sort((a, b) => a.getTime() - b.getTime())[0] ?? null);

/**
 * Whether it's optional for them, and the due date that counts. Optional homework has none, so it's never late or missing, and it can always change.
 * `on` is nothing while they're on no team. An Interview Prep Task that was due before they joined isn't held against them.
 */
export function whatCounts(item: Item, on: OnTeam | undefined): { optional: boolean; due: Date | null } {
  const { interviewPrep, tour, due } = item;
  if (tour === "TEAM") return on ? { optional: false, due: tourDue(item, on.any) } : { optional: true, due: null };
  const since = on?.noProject ?? null;
  const optional = interviewPrep && (since === null || (due !== null && due <= since));
  return { optional, due: optional ? null : due };
}

type Stay = { joinedAt: Date; leftAt: Date | null };

/** Since when someone is on a team without a project, from all their stays on those. Going from one to another within a day doesn't start over. */
export function sinceWhen(stays: readonly Stay[]): Date | null {
  const now = stays.filter(({ leftAt }) => leftAt === null).map(({ joinedAt }) => joinedAt.getTime());
  if (now.length === 0) return null;
  let since = Math.min(...now);
  const ended = stays.flatMap(({ joinedAt, leftAt }) => (leftAt ? [{ from: joinedAt.getTime(), to: leftAt.getTime() }] : [])).sort((a, b) => b.to - a.to);
  for (const { from, to } of ended) if (to >= since - DAY) since = Math.min(since, from);
  return new Date(since);
}
