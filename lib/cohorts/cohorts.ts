// What a cohort looks like on staff's pages, and what the browser may send about one. Pure,
// shared by the pages and the routes.

import { z } from "zod";

import { TRACKS } from "../permissions";

export const SEASONS = ["SPRING", "SUMMER", "FALL"] as const;
export type SeasonName = (typeof SEASONS)[number];
export const SEASON_LABELS: Record<SeasonName, string> = { SPRING: "Spring", SUMMER: "Summer", FALL: "Fall" };

/** The most people in one change. A cohort has about 90 in a track. */
export const MOST_AT_ONCE = 500;

const id = z.string().min(1).max(64);
/** A day from a date box, or nothing yet. */
const day = z.union([z.literal(""), z.iso.date("Pick a day.")]);

export const cohortSchema = z
  .strictObject({
    /** Null for a new one. */
    id: id.nullable(),
    name: z.string().trim().min(1, "Give it a name.").max(60, "Keep the name under 60 characters."),
    season: z.enum(SEASONS, { message: "Pick a season." }),
    year: z.number({ message: "Type a year." }).int("Type a year.").min(2010, "Type a year from 2010 on.").max(2100, "Type a year."),
    startsOn: day,
    endsOn: day,
  })
  .refine(({ startsOn, endsOn }) => !startsOn || !endsOn || startsOn <= endsOn, { message: "The last day can't be before the first.", path: ["endsOn"] });
export type CohortInput = z.infer<typeof cohortSchema>;

const track = z.enum(TRACKS).nullable();
export const memberSchema = z.strictObject({ cohortId: id, userId: id, member: z.boolean() });
export const dropSchema = z.strictObject({ cohortId: id, userId: id, drop: z.boolean() });
/** `from` is what the page showed, so nobody undoes a change they haven't seen. */
export const trackSchema = z.strictObject({ cohortId: id, userIds: z.array(id).min(1).max(MOST_AT_ONCE), from: track, to: track });
export const partnerSchema = z.strictObject({ cohortId: id, userId: id, partner: z.boolean() });
/** Nobody in `userIds` is for a cohort whose fellows are alumni already, with keys that still work. `keys` are the ones the page said it would pause. */
export const finishSchema = z.strictObject({ cohortId: id, userIds: z.array(id).max(MOST_AT_ONCE), keys: z.array(z.string().min(1).max(32)).max(5 * MOST_AT_ONCE) }).refine(({ userIds, keys }) => userIds.length + keys.length > 0, "Pick someone first.");

/** The address of a new cohort, like "spring-2027". It stays when the cohort gets another name, because links have it. */
export const slugFor = ({ season, year }: Pick<CohortInput, "season" | "year">, taken: readonly string[]) => {
  const slug = `${season.toLowerCase()}-${year}`;
  for (let number = 1; ; number += 1) {
    const one = number === 1 ? slug : `${slug}-${number}`;
    if (!taken.includes(one)) return one;
  }
};

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });
/** From days like 2027-01-25. */
export function daysInWords(startsOn: string | null, endsOn: string | null): string {
  const [from, to] = [startsOn, endsOn].map((one) => one && DAY.format(new Date(`${one}T00:00:00Z`)));
  if (from && to) return `${from} to ${to}`;
  return from ? `From ${from}` : to ? `Until ${to}` : "No dates yet";
}

export type CohortWhen = "coming" | "now" | "over";
export const WHEN_LABELS: Record<CohortWhen, string> = { coming: "Not started", now: "Now", over: "Over" };
