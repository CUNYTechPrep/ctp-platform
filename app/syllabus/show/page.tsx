import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EARLY } from "@/lib/attendance/marks";
import { inPlace, type DocsPlace } from "@/lib/class-docs/access";
import { fileOf } from "@/lib/class-docs/files";
import { SHOW, SYLLABUS } from "@/lib/class-docs/parts";
import { loadClassHomework, loadSyllabus } from "@/lib/class-docs/service";
import { firstOf, type Search } from "@/lib/homework/page-access";
import { weekParam } from "@/lib/homework/weeks";

import { picksOf } from "../../class-docs/docs-frame";
import { withClassDocs } from "../../class-docs/open-docs";
import { ShowView } from "./show-view";

export const metadata: Metadata = { title: "Syllabus in class | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

const canShow = ({ mayShow, track }: DocsPlace) => mayShow && fileOf(track) !== null;

/** For the TAs and instructors of the track, to put on a screen. It never has a draft, and nothing about any one fellow. It opens on the class that starts within the hour. */
export default async function ShowPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const asked = firstOf(search.week);
  const wanted = asked === undefined ? null : (weekParam(asked) ?? notFound());
  const data = await withClassDocs(
    SHOW,
    search,
    async ({ place, places, now }, db) => {
      if (!place) notFound();
      const syllabus = await loadSyllabus(db, fileOf(place.track)!, place, now, { wanted, drafts: false, early: EARLY });
      return { place, places, line: syllabus.line, open: syllabus.open, homework: syllabus.open && (await loadClassHomework(db, place, syllabus.open.week, now)) };
    },
    canShow,
  );
  const { place, places, line, open, homework } = data;
  return (
    <ShowView
      sectionName={place.sectionName}
      picks={picksOf(SHOW, places, place, { week: wanted })}
      syllabus={{ line, open }}
      homework={homework}
      hrefOf={(week) => `${SHOW}${inPlace(places, place, week)}`}
      backHref={`${SYLLABUS}?${new URLSearchParams({ semester: place.semesterSlug, section: place.sectionSlug, ...(open ? { week: String(open.week) } : {}) })}`}
    />
  );
}
