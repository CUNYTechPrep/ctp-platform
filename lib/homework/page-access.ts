// The first step of every homework page: who is asking, and the section they see it as.

import { notFound } from "next/navigation";

import type { Db } from "../auth/store";
import { requireUser, withViewer, type CurrentSession } from "../auth/session";
import { fellowPlace, loadHomeworkViewer, reviewSections, type HomeworkPlace, type HomeworkViewer, type ReviewSection } from "./access";

export type HomeworkReader = {
  session: CurrentSession;
  viewer: HomeworkViewer;
  /** Their own section, or for a TA or instructor the one they picked. Null when they aren't in one. */
  place: HomeworkPlace | null;
  /** What a TA or instructor can pick from. Empty for a fellow, who only has their own. */
  sections: ReviewSection[];
  /** Goes on the end of a homework link, so the next page shows the same section. */
  inSection: string;
  /** Fellows work here. A TA or an instructor only looks, and nothing they type is saved. */
  canWork: boolean;
};

/** What a page got after the "?". */
export type Search = Record<string, string | string[] | undefined>;
export const firstOf = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** `section` is the one asked for in the address. It only matters to someone who looks after sections. */
export async function withHomeworkReader<T>(next: string, fn: (reader: HomeworkReader, db: Db) => Promise<T>, section?: string): Promise<T> {
  await requireUser(next);
  return withViewer(async (session, db) => {
    if (!session) notFound();
    const viewer = await loadHomeworkViewer(db, session.user);
    if (viewer.onlyReviews && viewer.places.length === 0) notFound();
    const own = fellowPlace(viewer);
    const sections = own ? [] : await reviewSections(db, viewer);
    const picked = section === undefined ? sections[0] : sections.find(({ slug }) => slug === section);
    if (!picked && sections.length > 0) notFound();
    const place = own ?? (picked ? { sectionId: picked.id, sectionName: picked.name, sectionSlug: picked.slug, cohortId: picked.cohortId, semesterId: picked.semesterId } : null);
    return fn({ session, viewer, place, sections, inSection: sections.length > 1 && picked ? `?section=${picked.slug}` : "", canWork: own !== null }, db);
  });
}
