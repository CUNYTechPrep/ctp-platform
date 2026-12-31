// What's still open from before someone joined, for the pages and for late-joiner.ts. Pure.

import type { HomeworkWeek, WeekItem } from "./fellow";

export type OldWork = { week: number; count: number; /** How many of them they asked about and got a no for. */ refused: number };
/** For whoever may excuse it at once. */
export type LateJoiner = { work: OldWork[]; /** The weeks they can have joined in. */ weeks: number[]; /** How many are excused this way now. */ given: number };

/** What's still open and was due with a class, also when they asked about it. A quiz that nobody closed
 * counts too, because the promotion list has it as missing. A pitch that can still come in on its own date isn't old. */
export const isOld = ({ optional, progress, closes, ownDue }: WeekItem) => !optional && (progress === "past-due" || progress === "excuse-asked" || ((progress === "not-started" || progress === "started") && !closes && ownDue === undefined));

/** How much is open from each week. `no` has the slugs of what they got a no for. */
export const oldWork = (weeks: readonly HomeworkWeek[], no: ReadonlySet<string> = new Set()): OldWork[] =>
  weeks.flatMap(({ week, items }) => {
    const old = items.filter(isOld);
    return old.length > 0 ? [{ week, count: old.length, refused: old.filter(({ slug }) => no.has(slug)).length }] : [];
  });
export const before = (work: readonly OldWork[], joined: number) => work.reduce((sum, { week, count, refused }) => (week < joined ? { count: sum.count + count, refused: sum.refused + refused } : sum), { count: 0, refused: 0 });

/** Every week after the first one with something open, until this week. */
export function weeksToPick(work: readonly OldWork[], thisWeek: number | null): number[] {
  const first = work[0]?.week;
  if (first === undefined || thisWeek === null) return [];
  return Array.from({ length: Math.max(0, thisWeek - first) }, (_, at) => first + 1 + at);
}
