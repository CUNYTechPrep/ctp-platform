// Sprints, streaks and what a class did together, from the badges that teams have. It never ranks anyone. Pure.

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

export const badgesIn = (badges: readonly EarnedBadge[], weeks: readonly number[]): EarnedBadge[] => badges.filter(({ week }) => weeks.includes(week));

/** How many teams have every badge of a kind that they could get, out of the ones that could get any. */
export type Together = { kind: string; done: number; of: number };
/** What the class did together in these weeks. A team without a chance at a badge is in neither number. A kind that no team finished isn't in it, because this is something to cheer for. */
export function together(teams: readonly { badges: readonly EarnedBadge[]; /** What it could have by now. */ could: readonly EarnedBadge[] }[], kinds: readonly string[], weeks: readonly number[]): Together[] {
  return kinds.flatMap((kind) => {
    const counted = teams.map(({ badges, could }) => [badgesIn(could, weeks).filter(({ badge }) => badge === kind), badges] as const).filter(([its]) => its.length > 0);
    const done = counted.filter(([its, badges]) => its.every(({ week }) => badges.some((one) => one.badge === kind && one.week === week))).length;
    return done > 0 ? [{ kind, done, of: counted.length }] : [];
  });
}

/** One app that several teams build: how many of them finished every milestone they could in these weeks. */
export type AppTogether = { name: string; done: number; of: number };
/** With fewer teams than this, a total says too much about each of them. */
const TEAMS_FOR_A_TOTAL = 3;
/** The same count for each app, from A to Z. It never says which teams. */
export const appsTogether = (apps: readonly { name: string; teams: Parameters<typeof together>[0] }[], kind: string, weeks: readonly number[]): AppTogether[] =>
  apps.flatMap(({ name, teams }) => together(teams, [kind], weeks).filter(({ of }) => of >= TEAMS_FOR_A_TOTAL).map(({ done, of }) => ({ name, done, of }))).sort((a, b) => a.name.localeCompare(b.name));
export const appInWords = ({ name, done, of }: AppTogether, running: boolean) => `${name}: ${done} of ${of} teams finished their milestones${running ? " so far" : ""}.`;

/** How many weeks right after each other have this badge, up to now. The week that's running can still be open. */
export function streakOf(badges: readonly EarnedBadge[], kind: string, now: number | null): number {
  const weeks = new Set(badges.filter(({ badge }) => badge === kind).map(({ week }) => week));
  if (now === null) return 0;
  let last = weeks.has(now) ? now : now - 1;
  let count = 0;
  while (weeks.has(last)) [count, last] = [count + 1, last - 1];
  return count;
}

/** The streak as it was at the end of these weeks, or as it is now while they go on. */
export function streakAt(badges: readonly EarnedBadge[], kind: string, weeks: readonly number[], now: number | null): number {
  const last = weeks.at(-1);
  if (now === null || last === undefined || now <= last) return streakOf(badges, kind, now);
  return streakOf(badges.filter(({ week }) => week <= last), kind, last + 1);
}

export const weeksInWords = (weeks: readonly number[]) => `${weeks.length === 1 ? "Week" : "Weeks"} ${new Intl.ListFormat("en").format(weeks.map(String))}`;
