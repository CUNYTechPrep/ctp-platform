// Which semester of a cohort counts now, and the track someone has in it. A cohort is a year with a fall and a
// spring semester (docs/cohorts.md). Pure, except for the queries' pieces.

import type { Prisma } from "../generated/prisma/client";
import { dayInNewYork } from "./ai/key-dates";
import type { Db, Tx } from "./auth/store";
import { goingOn, isoDay } from "./going-on";
import type { TrackName } from "./permissions";

/** In the order they come. */
export const TERMS = ["FALL", "SPRING"] as const;
export type TermName = (typeof TERMS)[number];
export const TERM_LABELS: Record<TermName, string> = { FALL: "Fall", SPRING: "Spring" };
export const TERM_SLUGS: Record<TermName, string> = { FALL: "fall", SPRING: "spring" };
/** A semester with its cohort, like "C12, Fall". */
export const SEMESTER_NAME = { term: true, cohort: { select: { name: true } } } satisfies Prisma.SemesterSelect;
export const semesterName = ({ term, cohort }: { term: TermName; cohort: { name: string } }) => `${cohort.name}, ${TERM_LABELS[term]}`;
/**
 * Prisma reads a semester and its cohort a moment after the row they belong to. So in a list, one that was just deleted is null, whatever
 * its type says, and the list leaves that row out.
 */
export const isStillThere = (semester: { cohort: object | null } | null): boolean => Boolean(semester?.cohort);
/** For a spring track that nobody set yet. We never fill in the one from fall. */
export const NOT_DECIDED = "Not decided yet";
export const termFrom = (value: unknown): TermName | null => TERMS.find((term) => TERM_SLUGS[term] === value) ?? null;

type Days = { term: TermName; startsOn: Date | null };

/** The first day has come, in New York. */
const started = ({ startsOn }: { startsOn: Date | null }, now: Date) => startsOn !== null && isoDay(startsOn) <= dayInNewYork(now);

/**
 * The semester that's running. One runs until the next one of its cohort starts, also over the break, and the first
 * one counts before it starts. A semester without a first day isn't running while the other one has it. It's null when
 * neither has one, because nobody can tell then.
 */
export function runningTerm(semesters: readonly Days[], now: Date): TermName | null {
  const [fall, spring] = TERMS.map((term) => semesters.find((one) => one.term === term));
  if (spring && started(spring, now)) return "SPRING";
  if (fall?.startsOn) return "FALL";
  return spring?.startsOn ? "SPRING" : null;
}
/** For a page that has to show one. */
export const termToShow = (semesters: readonly Days[], now: Date): TermName => runningTerm(semesters, now) ?? "SPRING";

/** The semesters that the next one hasn't taken over from, for a query. The ones of a cohort that's over aren't in it. */
export const semesterNow = (now: Date) =>
  ({ cohort: goingOn(now), OR: [{ term: "SPRING" }, { cohort: { semesters: { none: { term: "SPRING", startsOn: { lte: new Date(`${dayInNewYork(now)}T00:00:00Z`) } } } } }] }) satisfies Prisma.SemesterWhereInput;
export const isRunning = async (db: Pick<Db | Tx, "semester">, id: string, now: Date) => (await db.semester.count({ where: { AND: [{ id }, semesterNow(now)] } })) > 0;
/** The same for one that's there already, when its cohort is going on. */
export const isPast = (term: TermName, semesters: readonly Days[], now: Date) => term === "FALL" && semesters.some((one) => one.term === "SPRING" && started(one, now));

/** The sections someone looks after now, as a TA or an instructor. */
export const looksAfter = (now: Date) => ({ role: { in: ["TA" as const, "INSTRUCTOR" as const] }, section: { semester: semesterNow(now) } });

/** What a place in a cohort says about tracks. */
export const PLACE_TRACKS = { tracks: { select: { track: true, semester: { select: { term: true } } } }, cohort: { select: { semesters: { select: { term: true, startsOn: true } } } } } satisfies Prisma.CohortMembershipSelect;
export type PlaceTracks = { tracks: readonly { track: TrackName; semester: { term: TermName } }[]; cohort: { semesters: readonly Days[] } };

/** The semester is read a moment after the track, so one that was just deleted is missing. */
export const trackIn = ({ tracks }: Pick<PlaceTracks, "tracks">, term: TermName): TrackName | null => tracks.find(({ semester }) => semester?.term === term)?.track ?? null;

/**
 * Whose fellow someone is now, for each place. The staff of any track in a group may look after them, and an empty
 * group is a fellow without a track.
 * - Only the track of the semester that's running counts. One that's set early for spring gives its staff nothing
 *   before spring's first day, and a fall track nothing after it.
 * - When nobody can tell which one is running, both count, so it takes the staff of each.
 */
export type TrackGroup = readonly TrackName[];
export function trackGroups(places: readonly PlaceTracks[], now: Date): TrackGroup[] {
  return places.flatMap((place): TrackGroup[] => {
    // Prisma reads the cohort a moment after the place, so one that was just deleted is missing.
    if (!place.cohort) return [];
    const running = runningTerm(place.cohort.semesters, now);
    if (running) {
      const track = trackIn(place, running);
      return [track ? [track] : []];
    }
    const both = TERMS.map((term) => trackIn(place, term)).filter((track) => track !== null);
    return both.length > 0 ? both.map((track) => [track]) : [[]];
  });
}
/** Every track in them once. */
export const tracksOf = (groups: readonly TrackGroup[]): TrackName[] => [...new Set(groups.flat())];
