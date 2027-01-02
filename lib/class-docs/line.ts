// Where a class is in its semester: one stop for each week, from the dates of its classes. Pure.

import { sprintOf, sprintWeeks } from "../team-badges/board";
import { TEAM_BADGES } from "../team-badges/sets";
import type { TrackName } from "../permissions";
import { currentWeek, formatClassTime, type ClassDate } from "../homework/weeks";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** How many weeks without a class are between two classes. */
const weeksBetween = (one: Date, next: Date) => Math.max(0, Math.round((next.getTime() - one.getTime()) / WEEK_MS) - 1);

export type Stop = {
  week: number;
  /** Null when that week has no class date. */
  at: Date | null;
  is: "past" | "here" | "coming";
  /** How many weeks without a class come right after it, like a break. */
  weeksOff: number;
};
export type ClassLine = {
  stops: Stop[];
  /** "none" has no dates at all. "over" is from a week after the last class on. */
  phase: "none" | "before" | "running" | "over";
  /** The week that the syllabus opens on. Null without any week. */
  opensOn: number | null;
};

/**
 * This week is the one whose class came last, the same as on the homework pages, also over a break. `early` is how long
 * before a class it counts already. `others` are weeks that have something to read, and maybe no class.
 */
export function lineOf(classes: readonly ClassDate[], others: readonly number[], now: Date, early = 0): ClassLine {
  const at = new Date(now.getTime() + early);
  const dated = [...classes].sort((a, b) => a.week - b.week);
  const dateOf = new Map(dated.map(({ week, startsAt }) => [week, startsAt]));
  const weeks = [...new Set([...dateOf.keys(), ...others])].sort((a, b) => a - b);
  // A class can move to after the one of the next week.
  const byDate = [...dated].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const [first, last] = [byDate[0], byDate.at(-1)];
  const phase = !first || !last ? "none" : at < first.startsAt ? "before" : now.getTime() >= last.startsAt.getTime() + WEEK_MS ? "over" : "running";
  const here = phase === "running" ? currentWeek(dated, at) : null;
  const stateOf = (week: number): Stop["is"] => {
    if (phase === "over") return "past";
    if (here === null) return "coming";
    if (week === here) return "here";
    const [mine, current] = [dateOf.get(week), dateOf.get(here)];
    // A week without a class goes by its number.
    return (mine && current ? mine > current : week > here) ? "coming" : "past";
  };
  const stops = weeks.map((week): Stop => {
    const mine = dateOf.get(week);
    const next = dated.find((one) => one.week > week);
    return { week, at: mine ?? null, is: stateOf(week), weeksOff: mine && next ? weeksBetween(mine, next.startsAt) : 0 };
  });
  return { stops, phase, opensOn: here ?? (phase === "over" ? last!.week : (first?.week ?? weeks[0] ?? null)) };
}

/** "Sprint 2, week 1 of 2". Null for a week that's in no sprint, and on a track without sprints. */
export function sprintWords(track: TrackName, week: number): string | null {
  const sprints = TEAM_BADGES[track]?.sprints;
  if (!sprints || week > sprints.last) return null;
  const sprint = sprintOf(sprints, week);
  if (sprint === 0) return null;
  const its = sprintWeeks(sprints, sprint);
  return `Sprint ${sprint}, week ${its.indexOf(week) + 1} of ${its.length}`;
}

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
/** "Feb 5", in New York. */
export const shortDay = (date: Date) => DAY.format(date);
export const weeksOffWords = (weeks: number) => `${weeks} ${weeks === 1 ? "week" : "weeks"} off`;

/** "Week 3: Queues". Only the number for a week that isn't written yet. */
export const weekTitle = ({ week, text }: { week: number; text: { title: string } | null }) => (text?.title ? `Week ${week}: ${text.title}` : `Week ${week}`);

/** What comes next, in one line. */
export function nextInWords({ stops, phase }: ClassLine, now: Date): string {
  if (phase === "none") return "There are no class dates yet.";
  // By date, because a class can move to after the one of the next week.
  const byDate = stops.flatMap(({ week, at }) => (at ? [{ week, at }] : [])).sort((a, b) => a.at.getTime() - b.at.getTime());
  if (phase === "over") return `The last class was ${formatClassTime(byDate.at(-1)!.at)}.`;
  const next = byDate.find(({ at }) => at > now);
  if (!next) return "This is the last week.";
  const before = phase === "before" ? undefined : byDate[byDate.indexOf(next) - 1];
  const weeksOff = before ? weeksBetween(before.at, next.at) : 0;
  return `${phase === "before" ? "The first class" : "The next class"} is Week ${next.week}, ${formatClassTime(next.at)}${weeksOff > 0 ? `, after ${weeksOffWords(weeksOff)}` : ""}.`;
}
