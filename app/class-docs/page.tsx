import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { inPlace } from "@/lib/class-docs/access";
import { SHOW, SYLLABUS } from "@/lib/class-docs/parts";
import { loadHomework, loadSyllabus } from "@/lib/class-docs/service";
import { loadDocSets } from "@/lib/docs/sets";
import { firstOf, type Search } from "@/lib/homework/page-access";
import { weekParam } from "@/lib/homework/weeks";

import { aboutPlace, NoPlace, picksOf } from "./docs-frame";
import { withClassDocs } from "./open-docs";
import { SyllabusView } from "./syllabus-view";

export const metadata: Metadata = { title: "Syllabus | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** The syllabus of someone's section. It opens on this week, and each stop of the line opens another one. */
export default async function SyllabusPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const asked = firstOf(search.week);
  const wanted = asked === undefined ? null : (weekParam(asked) ?? notFound());
  const sets = await loadDocSets();
  const { place, places, now, viewer, data } = await withClassDocs(SYLLABUS, search, async ({ session, place, places, now, viewer }, db) => {
    if (!place) return { place, places, now, viewer, data: null };
    const homework = await loadHomework(db, place, session.user.id, now);
    const syllabus = await loadSyllabus(db, place, now, { wanted, drafts: place.mayEdit, more: homework?.map(({ week }) => week) });
    return { place, places, now, viewer, data: { syllabus, homework: homework && (homework.find(({ week }) => week === syllabus.open?.week) ?? null) } };
  });
  if (!place || !data) return <NoPlace sets={sets} droppedOut={viewer.droppedOut} />;
  const { syllabus, homework } = data;
  const week = syllabus.open?.week ?? null;
  return (
    <SyllabusView
      frame={{ sets, inSection: inPlace(places, place), picks: picksOf(SYLLABUS, places, place, { week: wanted }) }}
      description={aboutPlace(place)}
      syllabus={syllabus}
      homework={homework === null && !place.hasHomework ? undefined : homework}
      showProgress={place.as === "FELLOW"}
      inHomework={place.as === "FELLOW" ? "" : `?section=${place.sectionSlug}`}
      hrefOf={(one) => `${SYLLABUS}${inPlace(places, place, one)}`}
      editHref={place.mayEdit && week !== null ? `${SYLLABUS}/weeks/${week}/edit${inPlace(places, place)}` : null}
      showHref={place.mayShow ? `${SHOW}${inPlace(places.filter(({ mayShow }) => mayShow), place, wanted)}` : null}
      now={now}
    />
  );
}
