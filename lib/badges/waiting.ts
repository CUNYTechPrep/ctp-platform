// Why a promotion waits, for the fellow themselves: the same rules that lib/badges/ready.ts goes by, with what it's about. Pure.

import { isFlag, weeksThatMatter, type OwnClass } from "../attendance/marks";
import type { HomeworkWeek, Progress } from "../homework/fellow";
import type { ClassDate } from "../homework/weeks";
import type { TrackName } from "../permissions";
import { TEAM_BADGES } from "../team-badges/sets";
import { MOST_LATE, sprintsOver } from "./ready";
import { isMissing } from "./standing";

export type WaitingItem = { title: string; week: number; href: string; /** They asked to be excused, and it's waiting for an answer. */ asked: boolean };
export type Waiting = {
  /** Whether the track has the ladder. Without it, what's here is only to know. */
  ladder: boolean;
  /** Classes that count against them now: an absence, or a camera that was off. */
  classes: OwnClass[];
  missing: WaitingItem[];
  /** What came in late in the last two sprints, once that's more than what's fine. */
  late: WaitingItem[];
};

export function waitingFor({ track, weeks, classes, now }: { track: TrackName; weeks: readonly HomeworkWeek[]; classes: readonly OwnClass[]; now: Date }): Waiting {
  const dates: ClassDate[] = classes.map(({ week, startsAt }) => ({ week, startsAt }));
  const over = sprintsOver(track, dates, now);
  const matters = weeksThatMatter(track, over.at(-1)?.weeks ?? null);
  const ladder = TEAM_BADGES[track] !== undefined;
  const all = weeks.flatMap(({ week, due, items }) => items.filter(({ optional }) => !optional).map(({ title, slug, progress }) => ({ progress, due, week, item: { title, week, href: `/homework/week/${week}/${slug}`, asked: progress === "excuse-asked" } })));
  const recent = over.slice(-2).flatMap((sprint) => sprint.weeks);
  const late = all.filter(({ progress, week }) => (progress satisfies Progress) === "turned-in-late" && recent.includes(week));
  return {
    ladder,
    classes: classes.filter(({ outcome, week }) => isFlag(outcome) && matters(week)),
    missing: ladder ? all.filter((one) => isMissing(one, now)).map(({ item }) => item) : [],
    late: ladder && late.length > MOST_LATE ? late.map(({ item }) => item) : [],
  };
}
export const isWaiting = ({ classes, missing, late }: Waiting) => classes.length + missing.length + late.length > 0;
