import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { inPlace } from "@/lib/class-docs/access";
import { pageFrom, SYLLABUS } from "@/lib/class-docs/parts";
import { loadPage } from "@/lib/class-docs/service";
import { loadDocSets } from "@/lib/docs/sets";
import type { Search } from "@/lib/homework/page-access";

import { aboutTrack, NoPlace, picksOf } from "../docs-frame";
import { withClassDocs } from "../open-docs";
import { ClassPageView } from "./class-page-view";

type Props = { params: Promise<{ page: string }>; searchParams: Promise<Search> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${pageFrom((await params).page)?.title ?? "Page not found"} | CTP Engineering Platform` };
}

export const dynamic = "force-dynamic";

export default async function ClassDocsPage({ params, searchParams }: Props) {
  const page = pageFrom((await params).page) ?? notFound();
  const path = `${SYLLABUS}/${page.slug}`;
  const sets = await loadDocSets();
  const { place, places, viewer, text } = await withClassDocs(path, await searchParams, async ({ place, places, viewer }, db) => ({ place, places, viewer, text: place && (await loadPage(db, place, page.kind, place.mayEdit)) }));
  if (!place) return <NoPlace sets={sets} droppedOut={viewer.droppedOut} />;
  const inSection = inPlace(places, place);
  return (
    <ClassPageView
      frame={{ sets, inSection, picks: picksOf(path, places, place, { byTrack: true }) }}
      page={page}
      description={aboutTrack(place)}
      text={text}
      editHref={place.mayEdit ? `${path}/edit${inSection}` : null}
      ownLevel={place.as === "FELLOW"}
    />
  );
}
