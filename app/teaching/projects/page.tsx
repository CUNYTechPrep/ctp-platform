import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TeamsTabs } from "@/app/teaching/teams-tabs";
import { reviewSections } from "@/lib/homework/access";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { loadProjects } from "@/lib/pitches/list";

import { ProjectsView } from "./projects-view";

export const metadata: Metadata = { title: "Project pitches | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// The voting list, the pitches and the two dates of one section, for its own TA and the instructors of its track.
export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const wanted = firstOf((await searchParams).section);
  const data = await withHomeworkReader("/teaching/projects", async ({ viewer }, db) => {
    const sections = (await reviewSections(db, viewer)).filter(({ mayAnswer }) => mayAnswer);
    const section = wanted === undefined ? sections[0] : sections.find(({ slug }) => slug === wanted);
    if (!section) notFound();
    return { sections: sections.map(({ slug, name }) => ({ slug, name })), first: (await loadProjects(db, viewer, section, new Date())) ?? notFound() };
  });
  return (
    <>
      <TeamsTabs current="/teaching/projects" />
      <ProjectsView key={data.first.section.id} {...data} />
    </>
  );
}
