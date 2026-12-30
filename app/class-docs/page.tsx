import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { inPlace } from "@/lib/class-docs/access";
import { loadFile } from "@/lib/class-docs/files";
import { SHOW, SYLLABUS } from "@/lib/class-docs/parts";
import { loadHomework, loadSyllabus } from "@/lib/class-docs/service";
import { sectionProblems } from "@/lib/class-docs/syllabus-file";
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
    const file = await loadFile(place.track);
    const syllabus = await loadSyllabus(db, file, place, now, { wanted, drafts: place.seesDrafts, more: homework?.map(({ week }) => week) });
    // An instructor has every section of the track in this semester here.
    const names = places.filter(({ track, semesterId }) => track === place.track && semesterId === place.semesterId).map(({ sectionName }) => sectionName);
    const problems = place.seesDrafts ? [...file.problems, ...sectionProblems(file, names)].sort((a, b) => a.line - b.line) : [];
    return { place, places, now, viewer, data: { syllabus, problems, homework: homework && (homework.find(({ week }) => week === syllabus.open?.week) ?? null) } };
  });
  if (!place || !data) return <NoPlace sets={sets} droppedOut={viewer.droppedOut} />;
  const { syllabus, problems, homework } = data;
  return (
    <SyllabusView
      frame={{ sets, inSection: inPlace(places, place), picks: picksOf(SYLLABUS, places, place, { week: wanted }) }}
      description={aboutPlace(place)}
      syllabus={syllabus}
      problems={problems}
      homework={homework === null && !place.hasHomework ? undefined : homework}
      showProgress={place.as === "FELLOW"}
      inHomework={place.as === "FELLOW" ? "" : `?section=${place.sectionSlug}`}
      hrefOf={(one) => `${SYLLABUS}${inPlace(places, place, one)}`}
      showHref={place.mayShow ? `${SHOW}${inPlace(places.filter(({ mayShow }) => mayShow), place, wanted)}` : null}
      now={now}
    />
  );
}
