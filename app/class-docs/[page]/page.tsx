import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { inPlace } from "@/lib/class-docs/access";
import { loadFile } from "@/lib/class-docs/files";
import { pageFrom, SYLLABUS } from "@/lib/class-docs/parts";
import { pageOf } from "@/lib/class-docs/service";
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
  const { place, places, viewer, text } = await withClassDocs(path, await searchParams, async ({ place, places, viewer }) => ({ place, places, viewer, text: place && pageOf(await loadFile(place.track), page.slug, place.seesDrafts) }));
  if (!place) return <NoPlace sets={sets} droppedOut={viewer.droppedOut} />;
  const inSection = inPlace(places, place);
  return (
    <ClassPageView
      frame={{ sets, inSection, picks: picksOf(path, places, place, { byTrack: true }) }}
      page={page}
      description={aboutTrack(place)}
      text={text}
      ownLevel={place.as === "FELLOW"}
    />
  );
}
