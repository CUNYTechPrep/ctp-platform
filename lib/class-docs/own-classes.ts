// What a fellow's class is about now, for their dashboard: the week that the syllabus opens on, and the class docs that have something
// to read. Who reads what is decided in access.ts, and a draft never gets here. Server only.

import type { Db } from "../auth/store";
import { fellowPlace, type HomeworkViewer } from "../homework/access";
import type { TrackName, Who } from "../permissions";
import { docsPlaces, inPlace } from "./access";
import { fileOf, hasSyllabus, linkOf } from "./files";
import { nextInWords, weekTitle } from "./line";
import { CLASS_DOCS, CLASS_PAGES, SYLLABUS } from "./parts";
import { loadSyllabus, pageOf } from "./service";

export type OwnClass = {
  track: TrackName;
  syllabus: { href: string; title: string; /** The week that's on now. Before the first class and after the last one there's none. */ thisWeek: boolean; /** When the next class is. Null for a syllabus that's a document somewhere else. */ next: string | null };
  /** The class docs of the track that are written. */
  docs: { href: string; title: string }[];
};

/** One for each section someone is a fellow in, their own first. Empty for everyone else, and for a track without a syllabus. */
export async function loadOwnClasses(db: Db, viewer: HomeworkViewer, who: Who, now: Date): Promise<OwnClass[]> {
  if (!fellowPlace(viewer)) return [];
  const places = (await docsPlaces(db, viewer, who, now)).filter(({ track }) => hasSyllabus(track));
  const withDocs = places.filter(({ track }) => fileOf(track) !== null);
  return Promise.all(
    places.filter(({ as }) => as === "FELLOW").map(async (place): Promise<OwnClass> => {
      const { track } = place;
      const file = fileOf(track);
      if (!file) return { track, syllabus: { href: linkOf(track)!, title: "Open the syllabus", thisWeek: false, next: null }, docs: [] };
      const { line, open } = await loadSyllabus(db, file, place, now, { drafts: false });
      return {
        track,
        syllabus: { href: `${SYLLABUS}${inPlace(places, place)}`, title: open ? weekTitle(open) : "Open the syllabus", thisWeek: line.phase === "running", next: nextInWords(line, now) },
        docs: CLASS_PAGES.filter(({ slug }) => pageOf(file, slug, false)).map(({ slug, title }) => ({ href: `${CLASS_DOCS}/${slug}${inPlace(withDocs, place)}`, title })),
      };
    }),
  );
}
