// Who's ready to be looked at for the next level: the part of "Before you can move up" that the platform knows. It says that someone's
// homework and attendance don't stand in the way, and never that they should move up. Pure.

import { heldBack, isFlag } from "../attendance/marks";
import type { ClassOutcome } from "../attendance/service";
import { dueAt, type ClassDate } from "../homework/weeks";
import type { TrackName } from "../permissions";
import { sprintWeeks } from "../team-badges/board";
import { TEAM_BADGES } from "../team-badges/sets";
import { LEVELS } from "./badges";
import type { WeekCount } from "./weeks";

/** How many can come in late in the last two sprints. Excused work is never late. */
export const MOST_LATE = 2;

export type SprintOver = { weeks: number[]; /** When everything of its last week is due. A level that's given from then on, until the next one is over, is for this sprint. */ over: Date };

/**
 * The sprints that are over in a section: everything of their last week is due. That's in the next class, where teams demo the sprint, so the
 * note after it can go out from then on. They demo the last sprint in its own last class, and it's over a class later, or with that one when
 * no class comes after it.
 */
export function sprintsOver(track: TrackName, classes: ClassDate[], now: Date): SprintOver[] {
  const sprints = TEAM_BADGES[track]?.sprints;
  if (!sprints) return [];
  return Array.from({ length: sprints.count }, (_, at) => sprintWeeks(sprints, at + 1)).flatMap((weeks, at) => {
    const last = weeks.at(-1)!;
    const over = dueAt(classes, last) ?? (at === sprints.count - 1 ? classes.find(({ week }) => week === last)?.startsAt : null);
    return over && over <= now ? [{ weeks, over }] : [];
  });
}

type Asked = { level: number; levelAt: Date | null; weeks: readonly WeekCount[]; over: readonly SprintOver[]; /** From the classes that are confirmed. One that isn't holds nobody back. */ outcomes?: readonly ClassOutcome[] };

/**
 * On the list once a sprint is over since their level last went up, with an entry to read from that time. Everything that's due is in or
 * excused, and no more than two came in late in the last two sprints. In the last sprint, every class was attended or excused, with the
 * camera on when it was remote.
 */
export function isReady({ level, levelAt, weeks, over, outcomes = [] }: Asked): boolean {
  if (level >= LEVELS.at(-1)!) return false;
  const since = over.filter((sprint) => levelAt === null || sprint.over > levelAt);
  if (since.length === 0) return false;
  if (heldBack(outcomes.filter(({ outcome }) => isFlag(outcome)).map(({ week }) => week), over.at(-1)!.weeks)) return false;
  const until = over.at(-1)!.weeks.at(-1)!;
  // Nobody moved them up yet, so what they wrote before the first sprint counts too.
  const from = levelAt === null ? 0 : since[0]!.weeks[0]!;
  const recent = over.slice(-2).flatMap((sprint) => sprint.weeks);
  const sum = (all: readonly WeekCount[], part: "late" | "missing") => all.reduce((total, { homework, entry }) => total + (homework?.[part] ?? 0) + (entry?.[part] ?? 0), 0);
  return weeks.some(({ week, entry }) => week >= from && week <= until && entry !== null && entry.done > 0) && sum(weeks, "missing") === 0 && sum(weeks.filter(({ week }) => recent.includes(week)), "late") <= MOST_LATE;
}
