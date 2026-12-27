// Cohorts for the database tests: one with both semesters, whose ids come from its address.

import type { TrackName } from "../permissions";
import type { TermName } from "../semesters";

const semesterId = (cohortId: string, term: TermName) => `${cohortId}:${term.toLowerCase()}`;

/** The id, the address and the two semesters of a new cohort. Homework and sections files name spring by the cohort's own address. */
export const twoSemesters = (slug: string, days: Partial<Record<TermName, string>> = {}) => {
  const startsOn = (term: TermName) => (days[term] ? new Date(days[term]) : null);
  return { id: slug, slug, semesters: { create: [{ id: semesterId(slug, "FALL"), term: "FALL" as const, slug: `${slug}-fall`, startsOn: startsOn("FALL") }, { id: semesterId(slug, "SPRING"), term: "SPRING" as const, slug, startsOn: startsOn("SPRING") }] } };
};
/** Where a section, a team or homework of that cohort belongs. */
export const inSemester = (cohortId: string, term: TermName = "SPRING") => ({ cohortId, semesterId: semesterId(cohortId, term) });
/** The tracks of someone's new place in that cohort. */
export const withTracks = (cohortId: string, tracks: Partial<Record<TermName, TrackName | null>>) => ({
  tracks: { create: Object.entries(tracks).flatMap(([term, track]) => (track ? [{ semesterId: semesterId(cohortId, term as TermName), track }] : [])) },
});
