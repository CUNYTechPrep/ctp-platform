// Whether one piece of homework is required of one person. This is the only place that decides it, so a page can't count
// something as late or missing that another page calls optional. Pure.
//
// Everything is, except an Interview Prep Task (`interviewPrep` on the item). That's required while someone is on a team
// without a project (`teams.noProject`), and optional for everyone else. Who's on one is in without-project.ts.

/** The due date is the section's. Null is for homework without one. */
type Item = { interviewPrep: boolean; due: Date | null };

/** `since` is when they joined a team without a project, or null while they're on none. What was due before that isn't held against them. */
export const isRequiredOf = ({ interviewPrep, due }: Item, since: Date | null): boolean => !interviewPrep || (since !== null && (due === null || due > since));

/** The same, with the due date that counts for them. Optional homework has none, so it's never late or missing, and it can always change. */
export function whatCounts(item: Item, since: Date | null): { optional: boolean; due: Date | null } {
  const optional = !isRequiredOf(item, since);
  return { optional, due: optional ? null : item.due };
}

const DAY = 24 * 60 * 60 * 1000;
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
