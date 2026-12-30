// The notes that TAs, instructors and staff take on each team after a week's class: how worried they are, from 1 to 5, and why. The words for
// each number are here and nowhere else. Pure, for the pages and the route.

import { z } from "zod";

export const WORRIES = [1, 2, 3, 4, 5] as const;
export type Worry = (typeof WORRIES)[number];
export const WORRY_WORDS: Record<Worry, string> = {
  1: "On track",
  2: "Small things to watch",
  3: "Slipping, check in with them",
  4: "Needs help this week",
  5: "May not finish without us",
};
export const worryInWords = (worry: Worry) => `${worry}, ${WORRY_WORDS[worry]}`;
export const isWorry = (value: unknown): value is Worry => WORRIES.some((one) => one === value);

export const MAX_NOTE = 1000;
export const MAX_FOLLOW_UP = 200;
/** This long after a cohort's last day, its notes are deleted. */
export const KEEP_DAYS = 90;

export type TeamNote = { id: string; week: number; worry: Worry; text: string; followUp: string; followedUp: boolean; /** Null once their account is gone. */ by: string | null; mine: boolean; at: string; /** Its author changed it after it was first saved. */ changed: boolean };

const line = (max: number) => z.string().max(max).transform((text) => text.trim());
/** `seen` is when the version on the page was saved, or null when there was none. */
export const noteSchema = z
  .object({ teamId: z.string().min(1).max(64), week: z.number().int().min(1).max(20), worry: z.union(WORRIES.map((one) => z.literal(one))), text: line(MAX_NOTE).pipe(z.string().min(1)), followUp: line(MAX_FOLLOW_UP), seen: z.iso.datetime().nullable() })
  .strict();
export type NoteChange = z.infer<typeof noteSchema>;
export const deleteSchema = z.object({ id: z.string().min(1).max(64), seen: z.iso.datetime() }).strict();
/** `seen` is the version on the page, so nobody ticks off something they never read. */
export const tickSchema = z.object({ id: z.string().min(1).max(64), done: z.boolean(), seen: z.iso.datetime() }).strict();

/** The numbers of the weeks before, one entry for each week. When two people differ, both are there, and nothing is averaged. */
export function worriesByWeek(notes: readonly Pick<TeamNote, "week" | "worry">[]): { week: number; worries: Worry[] }[] {
  const weeks = [...new Set(notes.map(({ week }) => week))].sort((a, b) => a - b);
  return weeks.map((week) => ({ week, worries: [...new Set(notes.filter((note) => note.week === week).map(({ worry }) => worry))].sort((a, b) => a - b) }));
}

/** The team with the highest number first, and the ones without a note last. The same number goes by name. */
export function mostWorried<T extends { name: string; notes: readonly Pick<TeamNote, "worry">[] }>(teams: readonly T[]): T[] {
  const highest = ({ notes }: T) => Math.max(0, ...notes.map(({ worry }) => worry));
  return [...teams].sort((a, b) => highest(b) - highest(a) || a.name.localeCompare(b.name));
}
