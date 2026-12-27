// What a cohort looks like on staff's pages, and what the browser may send about one. Pure,
// shared by the pages and the routes.

import { z } from "zod";

import { TRACKS } from "../permissions";
import { TERM_SLUGS, TERMS } from "../semesters";
import { auditNoteSchema } from "../admin/audit-note";

/** The most people in one change. A cohort has about 90 in a track. */
export const MOST_AT_ONCE = 500;

const id = z.string().min(1).max(64);
/** A day from a date box, or nothing yet. */
const day = z.union([z.literal(""), z.iso.date("Pick a day.")]);

const lastDay = "The last day can't be before the first.";
/** A cohort is a year, with a fall and a spring semester. Days can come later. */
export const cohortSchema = z
  .strictObject({
    /** Null for a new one. */
    id: id.nullable(),
    name: z.string().trim().min(1, "Give it a name.").max(60, "Keep the name under 60 characters."),
    fallStartsOn: day,
    fallEndsOn: day,
    springStartsOn: day,
    springEndsOn: day,
  })
  .refine(({ fallStartsOn: from, fallEndsOn: to }) => !from || !to || from <= to, { message: lastDay, path: ["fallEndsOn"] })
  .refine(({ springStartsOn: from, springEndsOn: to }) => !from || !to || from <= to, { message: lastDay, path: ["springEndsOn"] })
  .refine(({ fallStartsOn, fallEndsOn, springStartsOn, springEndsOn }) => [fallStartsOn, fallEndsOn].every((fall) => !fall || [springStartsOn, springEndsOn].every((spring) => !spring || fall < spring)), { message: "Spring has to come after fall.", path: ["springStartsOn"] });
export type CohortInput = z.infer<typeof cohortSchema>;

const track = z.enum(TRACKS).nullable();
/** What someone is in a cohort. A "MEMBER" is a fellow or an alum, whichever their account says. */
export const PLACES = ["MEMBER", "MENTOR", "STAFF"] as const;
export type PlaceName = (typeof PLACES)[number];
export const memberSchema = z.strictObject({ cohortId: id, userId: id, as: z.enum(PLACES), member: z.boolean() });
export const dropSchema = z.strictObject({ cohortId: id, userId: id, drop: z.boolean(), note: auditNoteSchema });
/** `from` is what the page showed, so nobody undoes a change they haven't seen. */
export const trackSchema = z.strictObject({ cohortId: id, term: z.enum(TERMS), userIds: z.array(id).min(1).max(MOST_AT_ONCE), from: track, to: track, note: auditNoteSchema });
export const partnerSchema = z.strictObject({ cohortId: id, userId: id, partner: z.boolean() });
/** What staff type to finish a cohort, like "close cohort c11". Capitals and spaces around it don't matter. */
export const closingWords = (name: string) => `close cohort ${name}`.toLowerCase().trim().replace(/\s+/g, " ");
export const saysToClose = (typed: string, name: string) => typed.toLowerCase().trim().replace(/\s+/g, " ") === closingWords(name);
/** Nobody in `userIds` is for a cohort whose fellows are alumni already, with keys that still work. `keys` are the ones the page said it would pause. */
export const finishSchema = z.strictObject({ cohortId: id, userIds: z.array(id).max(MOST_AT_ONCE), keys: z.array(z.string().min(1).max(32)).max(5 * MOST_AT_ONCE), /** What they typed to say they mean it. */ words: z.string().max(300) }).refine(({ userIds, keys }) => userIds.length + keys.length > 0, "Pick someone first.");

/** The addresses of a new cohort's semesters. Their homework folders have the same name. */
export const semesterSlugs = (cohort: string) => TERMS.map((term) => ({ term, slug: `${cohort}-${TERM_SLUGS[term]}` }));
/** The address of a new cohort, like "c13". It stays when the cohort gets another name, because links have it. */
export const slugFor = (name: string, taken: { cohorts: readonly string[]; semesters: readonly string[] }) => {
  const slug = name.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "cohort";
  for (let number = 1; ; number += 1) {
    const one = number === 1 ? slug : `${slug}-${number}`;
    if (!taken.cohorts.includes(one) && !semesterSlugs(one).some((semester) => taken.semesters.includes(semester.slug))) return one;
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
