// The first step of every page of the class docs: which section someone reads them for, and as what (lib/class-docs/access.ts).

import { notFound } from "next/navigation";

import { requireUser, withViewer, type CurrentSession } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import { docsPlaces, pickPlace, type DocsPlace } from "@/lib/class-docs/access";
import { loadHomeworkViewer, type HomeworkViewer } from "@/lib/homework/access";
import { firstOf, type Search } from "@/lib/homework/page-access";

export type DocsReader = { session: CurrentSession; viewer: HomeworkViewer; places: DocsPlace[]; /** Null for a fellow or staff without a section to read them for. */ place: DocsPlace | null; now: Date };

/** `only` leaves out sections, for a page that isn't for everyone who reads the docs. Without any left there's no such page. */
export async function withClassDocs<T>(next: string, search: Search, fn: (reader: DocsReader, db: Db) => Promise<T>, only?: (place: DocsPlace) => boolean): Promise<T> {
  await requireUser(next);
  return withViewer(async (session, db) => {
    if (!session) notFound();
    const now = new Date();
    const viewer = await loadHomeworkViewer(db, session.user, now);
    const all = await docsPlaces(db, viewer, session.user, now);
    const places = only ? all.filter(only) : all;
    if (places.length === 0 && (only || viewer.onlyReviews)) notFound();
    const place = pickPlace(places, { semester: firstOf(search.semester), section: firstOf(search.section) });
    if (!place && places.length > 0) notFound();
    return fn({ session, viewer, places, place, now }, db);
  });
}
