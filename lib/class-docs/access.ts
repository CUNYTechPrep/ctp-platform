// Who reads the syllabus and the class docs, and as what. Every page asks here.
//
// - A fellow reads the ones of their own section, in the semester that the homework pages show.
// - A TA reads them for every section of their track in that semester.
// - An instructor does too, and also in a semester of theirs that comes, to get it ready ahead. Only they see drafts, and what the file has wrong.
// - The staff of a track (who look after its fellows) read what's published, in the semesters that aren't over. Homework
//   isn't theirs to open, so they don't get its names here.
// - Whoever was dropped, and a fellow without a section, has none. Mentors, alumni and partners don't either.

import type { Db } from "../auth/store";
import { canPublish, canReadSection, fellowPlace, newestPlaces, reviewSections, type HomeworkViewer } from "../homework/access";
import { can, fellowsOf, isOnStaff, TRACKS, type TrackName, type Who } from "../permissions";
import { isGoingOn } from "../going-on";
import { fileOf, hasSyllabus, inMenu } from "./files";
import { isPast, isStillThere, runningTerm, SEMESTER_NAME, semesterName, semesterNow } from "../semesters";

export type DocsPlace = {
  semesterId: string;
  semesterSlug: string;
  /** "C12, Spring". */
  semesterName: string;
  track: TrackName;
  sectionId: string;
  sectionName: string;
  sectionSlug: string;
  cohortId: string;
  as: "FELLOW" | "TA" | "INSTRUCTOR" | "TRACK_STAFF";
  /** Sees drafts, and the lines of the file that can't be read. */
  seesDrafts: boolean;
  /** Can open the page to show in class. */
  mayShow: boolean;
  /** The homework pages show this section to them too, so links to it open. */
  hasHomework: boolean;
};

const SECTION = { id: true, name: true, slug: true, cohortId: true, semesterId: true, track: true, semester: { select: { slug: true, ...SEMESTER_NAME, cohort: { select: { name: true, startsOn: true, endsOn: true, semesters: { select: { term: true, startsOn: true } } } } } } } as const;

/** Every section someone reads the class docs of. The first one is the one that opens. */
export async function docsPlaces(db: Pick<Db, "section">, viewer: HomeworkViewer, who: Who, now: Date): Promise<DocsPlace[]> {
  const own = fellowPlace(viewer);
  const newest = newestPlaces(viewer).filter(({ dropped }) => !dropped);
  const asFellow = newest.filter(({ role }) => role === "FELLOW");
  const reviews = await reviewSections(db as Db, viewer);
  const shown = viewer.places[0]?.semesterId;
  const ahead = viewer.places.filter(({ role, semesterId }) => role === "INSTRUCTOR" && semesterId !== shown);
  const tracks = TRACKS.filter((track) => can(who, fellowsOf(track)));
  const ids = [...asFellow.map(({ sectionId }) => sectionId), ...reviews.map(({ id }) => id)];
  const or = [...(ids.length > 0 ? [{ id: { in: ids } }] : []), ...ahead.map(({ semesterId, track }) => ({ semesterId, track })), ...(tracks.length > 0 ? [{ track: { in: tracks }, semester: semesterNow(now) }] : [])];
  if (or.length === 0) return [];
  const rows = await db.section.findMany({ where: { OR: or }, select: SECTION, orderBy: { slug: "asc" } });

  const found = rows.flatMap((row): (DocsPlace & { order: number })[] => {
    const { id, name, slug, cohortId, semesterId, track, semester } = row;
    // Staff read the sections of every cohort, and one can be deleted right now.
    if (!isStillThere(semester)) return [];
    const { cohort } = semester;
    const past = !isGoingOn(cohort, now) || isPast(semester.term, cohort.semesters, now);
    // Where the homework pages are, what's over stays readable. Anywhere else only what runs or comes.
    if (semesterId !== shown && past) return [];
    const fellow = asFellow.some(({ sectionId }) => sectionId === id);
    const seesDrafts = canPublish(viewer, row);
    const mayShow = !fellow && canReadSection(viewer, row);
    const as = fellow ? "FELLOW" : seesDrafts ? "INSTRUCTOR" : mayShow ? "TA" : "TRACK_STAFF";
    if (as === "TRACK_STAFF" && !tracks.includes(track)) return [];
    const at = reviews.findIndex((review) => review.id === id);
    const running = semester.term === runningTerm(cohort.semesters, now) && cohort.startsOn !== null && cohort.startsOn <= now;
    // Their own section, then the ones they look after, then the rest. For staff what runs comes before what's still to come.
    const order = fellow ? (own?.sectionId === id ? 0 : 1) : at >= 0 ? 2 + at : semesterId === shown ? 1_000 : running ? 2_000 : 3_000;
    return [{ semesterId, semesterSlug: semester.slug, semesterName: semesterName(semester), track, sectionId: id, sectionName: name, sectionSlug: slug, cohortId, as, seesDrafts, mayShow, hasHomework: fellow ? own?.sectionId === id : own === null && at >= 0, order }];
  });
  return found.sort((a, b) => a.order - b.order).map(({ order: _order, ...place }) => place);
}

/** The tracks someone reads the class docs of. For the menu, so it doesn't look up any section. */
export function docsTracks(viewer: HomeworkViewer, who: Who): TrackName[] {
  const shown = viewer.places[0]?.semesterId;
  const places = viewer.places.filter(({ role, semesterId, dropped, past }) => !dropped && (semesterId === shown || (role === "INSTRUCTOR" && !past)));
  return TRACKS.filter((track) => can(who, fellowsOf(track)) || places.some((place) => place.track === track));
}

/**
 * Which of the two someone gets a link to. The syllabus: not while there's none for them, and a fellow without a track gets a page that says
 * what's missing. The class docs: only of a track whose file is here. Staff don't need homework of their own for either.
 */
export function linksToDocs(viewer: HomeworkViewer, who: Who, homework: boolean): { syllabus: boolean; docs: boolean } {
  const tracks = docsTracks(viewer, who);
  return { syllabus: homework ? inMenu(tracks) : isOnStaff(who) && tracks.some(hasSyllabus), docs: (homework || isOnStaff(who)) && tracks.some((track) => fileOf(track) !== null) };
}

/** What a page or a link asks for: the slug of a semester and of a section in it. Null when it isn't theirs. */
export function pickPlace(places: readonly DocsPlace[], { semester, section }: { semester?: string; section?: string }): DocsPlace | null {
  const semesterSlug = semester ?? places[0]?.semesterSlug;
  return places.find((place) => place.semesterSlug === semesterSlug && (section === undefined || place.sectionSlug === section)) ?? null;
}

/** The end of an address, so the next page is about the same section. Nothing when it's the one that opens by itself. */
export function inPlace(places: readonly DocsPlace[], place: Pick<DocsPlace, "semesterSlug" | "sectionSlug">, week?: number | null): string {
  const query = new URLSearchParams();
  if (place.semesterSlug !== places[0]?.semesterSlug) query.set("semester", place.semesterSlug);
  if (places.length > 1) query.set("section", place.sectionSlug);
  if (week) query.set("week", String(week));
  const text = query.toString();
  return text ? `?${text}` : "";
}
