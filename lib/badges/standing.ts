// How a fellow stands with their weekly entries, in words and numbers. It counts, and it judges nobody: nothing here
// looks at what an entry says. Pure, for the pages and the stories.

import type { Kudo } from "../homework/entry";
import type { Progress } from "../homework/fellow";

export type EntryWeek = { week: number; progress: Progress; due: Date | null };
export type EntryCounts = { /** The ones that are due, and any turned in before that. Without the excused ones. */ of: number; turnedIn: number; excused: number; missing: number };

const isIn = (progress: Progress) => progress === "turned-in" || progress === "turned-in-late";
/** Due, and neither turned in nor excused. One they asked about is missing until someone says yes. */
export const isMissing = ({ progress, due }: EntryWeek, now: Date) => progress === "past-due" || (progress === "excuse-asked" && due !== null && due <= now);

export function countEntries(weeks: readonly EntryWeek[], now: Date): EntryCounts {
  const turnedIn = weeks.filter(({ progress }) => isIn(progress)).length;
  const missing = weeks.filter((week) => isMissing(week, now)).length;
  return { of: turnedIn + missing, turnedIn, missing, excused: weeks.filter(({ progress }) => progress === "excused").length };
}

export function entriesInWords({ of, turnedIn, excused }: EntryCounts): string {
  if (of === 0) return excused > 0 ? `None due, ${excused} excused` : "None due yet";
  return `${turnedIn} of ${of} turned in${excused > 0 ? `, ${excused} excused` : ""}`;
}

/** A name or a login the way it's compared: without the case, extra spaces and a period at the end. */
export const plain = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.,;]+$/, "");

/** Whether someone wrote this fellow's name as who helped them. When another fellow has the same name, only the name with the GitHub login counts, which is how the name box writes it. */
export function names({ who }: Pick<Kudo, "who">, { name, login, sameName }: { name: string; login: string | null; sameName: boolean }): boolean {
  const written = plain(who);
  const own = plain(name);
  return written !== "" && ((login !== null && (written === plain(login) || written === `${own} (${plain(login)})` || written === plain(`${name} (${login})`))) || (!sameName && written === own));
}
