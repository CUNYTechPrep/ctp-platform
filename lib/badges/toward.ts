// What a fellow's accepted evidence shows for the next level, by the rules of the ladder: a level needs all four parts, evidence from earlier
// sprints counts, and after moving up there's at least one claim at that level or higher each sprint. It counts what people accepted, and never
// says that someone should move up. Pure.

import { DIMENSIONS, type Dimension } from "../homework/entry";
import { weeksInWords } from "../team-badges/board";
import { LEVELS, type Level } from "./badges";
import type { EntryFeedback } from "./evidence";
import type { SprintOver } from "./ready";
import type { WeekCount } from "./weeks";

export type TowardNext = {
  level: Level;
  /** Null at the last one. */
  next: Level | null;
  /** The newest week with evidence at the next level or higher, for each part. Null while there's none. */
  parts: { id: Dimension; week: number | null }[];
  /** The weeks of the sprints since their last move without an accepted claim at their level or higher. */
  without: number[][];
  /** The next move waits until they show their level again. Someone at FE1 has nothing to keep up. */
  waits: boolean;
  /** Accepted before there was a level to pick. Nobody guesses it. */
  noLevel: { id: Dimension; week: number }[];
};

/** What a fellow wrote in each part of an entry, with what was said about it. */
export type ToRead = { week: number; claims: Record<Dimension, { text: string }>; feedback: EntryFeedback };
/** A part that nobody has read as it is now. `changed` is one that had feedback, and says something else since. */
export type Unread = { id: Dimension; week: number; changed: boolean };

/** The parts without feedback on what they say now. Until someone reads them, nobody knows what they show. By week. */
export const unreadParts = (entries: readonly ToRead[]): Unread[] =>
  entries
    .flatMap(({ week, claims, feedback }) => DIMENSIONS.flatMap(({ id }) => (claims[id].text.trim() !== "" && (feedback[id].feedback?.changed ?? true) ? [{ id, week, changed: feedback[id].feedback !== null }] : [])))
    .sort((a, b) => a.week - b.week);

/** "5 parts from Weeks 5 and 6 have no feedback yet." Null without any. */
export function unreadInWords(unread: readonly Unread[]): string | null {
  if (unread.length === 0) return null;
  const one = unread.length === 1;
  const which = `${one ? "1 part" : `${unread.length} parts`} from ${weeksInWords([...new Set(unread.map(({ week }) => week))])}`;
  return unread.some(({ changed }) => changed) ? `${which} ${one ? "changed since the feedback" : "have no feedback yet, or changed since"}.` : `${which} ${one ? "has" : "have"} no feedback yet.`;
}

type Asked = { level: Level; levelAt: Date | null; entries: readonly { week: number; feedback: EntryFeedback }[]; weeks: readonly WeekCount[]; over: readonly SprintOver[] };

export function towardNext({ level, levelAt, entries, weeks, over }: Asked): TowardNext {
  const next = LEVELS.find((each) => each === level + 1) ?? null;
  const accepted = entries
    .flatMap(({ week, feedback }) => DIMENSIONS.flatMap(({ id }) => (feedback[id].feedback?.accepted ? [{ id, week, shows: feedback[id].feedback!.level }] : [])))
    .sort((a, b) => b.week - a.week);
  const strong = accepted.filter(({ shows }) => shows !== null && shows >= level).map(({ week }) => week);
  const without = over
    .filter((sprint) => levelAt === null || sprint.over > levelAt)
    .map(({ weeks: its }) => its)
    // A sprint they were excused from the whole time asks for nothing.
    .filter((its) => weeks.some(({ week, entry }) => its.includes(week) && entry !== null && entry.state !== "excused") && !strong.some((week) => its.includes(week)));
  return {
    level,
    next,
    parts: DIMENSIONS.map(({ id }) => ({ id, week: accepted.find((one) => one.id === id && next !== null && one.shows !== null && one.shows >= next)?.week ?? null })),
    without,
    waits: level > 1 && without.some((its) => !strong.some((week) => week > its.at(-1)!)),
    noLevel: accepted.filter(({ shows }) => shows === null).map(({ id, week }) => ({ id, week })),
  };
}

/** Evidence for the next level in all four parts, and nothing to show again first. */
export const showsNext = ({ next, parts, waits }: TowardNext) => next !== null && !waits && parts.every(({ week }) => week !== null);
