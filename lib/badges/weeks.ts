// A fellow's weeks as counts, without what's optional for them: how much of the homework came in, and whether it was on time. It has no titles, no
// answers and no reasons, because staff who don't teach read it too. It judges nobody. Pure, for the pages and the stories.

import type { HomeworkWeek, Progress, WeekItem } from "../homework/fellow";

export type CellState = "on-time" | "late" | "missing" | "excused" | "open";
/** Some homework of one week. `of` leaves out what's excused. */
export type Cell = { state: CellState; of: number; done: number; late: number; missing: number };
export type WeekCount = { week: number; due: Date | null; current: boolean; /** Null without any that week. */ homework: Cell | null; entry: Cell | null; kudos: number };

/** One piece of homework, and whether its own date is over. Project pitches have another date than the rest of their week. */
type Piece = { progress: Progress; pastDue: boolean };
export function cellOf(all: readonly Piece[]): Cell | null {
  if (all.length === 0) return null;
  const count = (...states: Progress[]) => all.filter(({ progress }) => states.includes(progress)).length;
  const late = count("turned-in-late");
  const done = count("turned-in") + late;
  const of = all.length - count("excused");
  // One they asked about is missing until someone says yes, and who reads this isn't told that they asked.
  const missing = all.filter(({ progress, pastDue }) => pastDue && !["turned-in", "turned-in-late", "excused"].includes(progress)).length;
  return { state: of === 0 ? "excused" : missing > 0 ? "missing" : late > 0 ? "late" : done === of ? "on-time" : "open", of, done, late, missing };
}

const isOver = (due: Date | null, now: Date) => due !== null && due <= now;

export const toWeekCounts = (weeks: readonly HomeworkWeek[], kudos: readonly { week: number }[], now: Date): WeekCount[] =>
  weeks.map(({ week, due, current, items }) => {
    const part = (entry: boolean) => cellOf(items.filter(({ kind, optional }) => !optional && (kind === "ENTRY") === entry).map(({ progress, closes }) => ({ progress, pastDue: isOver(closes ? closes.votes : due, now) })));
    return { week, due, current, homework: part(false), entry: part(true), kudos: kudos.filter((one) => one.week === week).length };
  });

/** The same from a list of homework, for a whole class at once. Without kudos, and no week is the current one. */
export function countWeeks(all: readonly { week: number; /** The week's. */ due: Date | null; ownDue?: Date; kind: WeekItem["kind"]; progress: Progress }[], now: Date): WeekCount[] {
  const weeks = [...new Map(all.map(({ week, due }) => [week, due]))];
  return weeks.map(([week, due]) => {
    const part = (entry: boolean) => cellOf(all.filter((item) => item.week === week && (item.kind === "ENTRY") === entry).map(({ progress, ownDue }) => ({ progress, pastDue: isOver(ownDue ?? due, now) })));
    return { week, due, current: false, homework: part(false), entry: part(true), kudos: 0 };
  });
}

/** Weeks with everything in on time. A late one or a missing one isn't counted, and never takes the others away. */
export const onTime = (cells: readonly (Cell | null)[]) => cells.filter((cell) => cell?.state === "on-time").length;
/** The weeks where the count paused. An excused week doesn't. */
const pausedIn = (weeks: readonly WeekCount[], part: "homework" | "entry") => weeks.filter((week) => week[part]?.state === "late" || week[part]?.state === "missing").map(({ week }) => week);

export function soFar(weeks: readonly WeekCount[], part: "homework" | "entry"): string {
  const count = onTime(weeks.map((week) => week[part]));
  const inWeeks = `${count} ${count === 1 ? "week" : "weeks"}`;
  return count > 1 && pausedIn(weeks, part).length === 0 ? `${inWeeks} in a row` : `${inWeeks} on time`;
}

const listed = (weeks: number[]) => `${weeks.length === 1 ? "Week" : "Weeks"} ${weeks.length === 1 ? weeks[0] : `${weeks.slice(0, -1).join(", ")} and ${weeks.at(-1)}`}`;

/** Why the homework count is lower than the weeks there were, or null. */
export function pauseNote(weeks: readonly WeekCount[]): string | null {
  const paused = pausedIn(weeks, "homework");
  return paused.length === 0 ? null : `Something was late or missing in ${listed(paused)}, so the homework count paused there. It goes on with the next week that's on time, and never back to zero.`;
}

export function cellInWords({ state, of, done, late, missing }: Cell): string {
  if (state === "excused") return "Excused";
  if (state === "missing") return `${missing} missing`;
  if (state === "late") return `${late} late`;
  return `${done} of ${of}`;
}

/** Everything of the semester in one line, for whoever decides about a level. */
export function semesterInWords(weeks: readonly WeekCount[]): string {
  const cells = weeks.flatMap(({ homework, entry }) => [homework, entry]).filter((cell) => cell !== null);
  const sum = (part: "done" | "late" | "missing") => cells.reduce((all, cell) => all + cell[part], 0);
  const [done, late, missing] = [sum("done"), sum("late"), sum("missing")];
  if (done + missing === 0) return "Nothing is turned in or due yet.";
  return `${missing === 0 ? "Everything that's due is turned in" : `${missing} ${missing === 1 ? "piece is" : "pieces are"} missing`}, and ${late === 0 ? "nothing came in late" : `${late} came in late`}.`;
}
