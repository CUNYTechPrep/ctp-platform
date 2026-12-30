// Sprints, places and streaks, from the badges that teams have. It ranks teams and never people. Pure.

import type { TeamBadgeSet } from "./sets";

export type EarnedBadge = { badge: string; week: number };
type Sprints = TeamBadgeSet["sprints"];

export function sprintWeeks({ first, weeks, count, last }: Sprints, sprint: number): number[] {
  const start = first + (sprint - 1) * weeks;
  return Array.from({ length: sprint === count ? last - start + 1 : weeks }, (_, at) => start + at);
}

/** The sprint a week is in. 0 before the first one, and the last one for good after it. */
export const sprintOf = ({ first, weeks, count }: Sprints, week: number): number => Math.min(count, Math.max(0, Math.floor((week - first) / weeks) + 1));

/** The sprint that a week's standup notes belong to: the page they're on, and what locks them. The classes before the first sprint are with that one, and the ones after the last with the last. */
export const sprintOfNotes = (sprints: Sprints, week: number): number => Math.max(1, sprintOf(sprints, week));

export type Placed<T> = { place: number; team: T; badges: EarnedBadge[] };
/** The three best places by badges earned in these weeks. A week without a badge counts as nothing. Teams with the same number share a place, and one without any has none. */
export function topTeams<T extends { name: string; badges: readonly EarnedBadge[] }>(teams: readonly T[], weeks: readonly number[]): Placed<T>[] {
  const counted = teams.map((team) => ({ team, badges: team.badges.filter(({ week }) => weeks.includes(week)) })).filter(({ badges }) => badges.length > 0);
  return counted
    .map((one) => ({ ...one, place: 1 + counted.filter(({ badges }) => badges.length > one.badges.length).length }))
    .filter(({ place }) => place <= 3)
    .sort((a, b) => a.place - b.place || a.team.name.localeCompare(b.team.name));
}

/** How many weeks right after each other have this badge, up to now. The week that's running can still be open. */
export function streakOf(badges: readonly EarnedBadge[], kind: string, now: number | null): number {
  const weeks = new Set(badges.filter(({ badge }) => badge === kind).map(({ week }) => week));
  if (now === null) return 0;
  let last = weeks.has(now) ? now : now - 1;
  let count = 0;
  while (weeks.has(last)) [count, last] = [count + 1, last - 1];
  return count;
}

export const weeksInWords = (weeks: readonly number[]) => `${weeks.length === 1 ? "Week" : "Weeks"} ${new Intl.ListFormat("en").format(weeks.map(String))}`;
