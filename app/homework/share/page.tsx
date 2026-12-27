import type { Metadata } from "next";
import { ArrowLeft, Flag } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { FilterLinks } from "@/components/homework/filter-links";
import { FlaggedList } from "@/components/homework/flagged-list";
import { reviewSections } from "@/lib/homework/access";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { loadFlagged } from "@/lib/homework/share";
import { FLAG_FILTERS, flagFilter } from "@/lib/homework/share-state";

export const metadata: Metadata = { title: "Flagged to share in class | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// The answers flagged in one section, to go through in class.
export default async function HomeworkSharePage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const filter = flagFilter(firstOf(search.kind));
  const { sections, section, answers } = await withHomeworkReader("/homework/share", async ({ viewer }, db) => {
    const sections = await reviewSections(db, viewer);
    const wanted = firstOf(search.section);
    const section = wanted === undefined ? sections[0] : sections.find(({ slug }) => slug === wanted);
    if (!section) notFound();
    return { sections, section, answers: await loadFlagged(db, section, filter.kind) };
  });
  const link = (slug: string, kind: string) => `/homework/share?section=${slug}&kind=${kind}`;

  return (
    <div className="max-w-3xl">
      <Link href={`/homework/review?section=${section.slug}`} className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" /> Who turned in what
      </Link>
      <PageHeader title="Flagged to share in class" description={`${section.name}. The one flagged last comes first.`} />
      <div className="mb-6 grid gap-3">
        {sections.length > 1 && <FilterLinks label="Section" options={sections.map(({ slug, name }) => ({ href: link(slug, filter.id), text: name, current: slug === section.slug }))} />}
        <FilterLinks label="Homework" options={FLAG_FILTERS.map(({ id, text }) => ({ href: link(section.slug, id), text, current: id === filter.id }))} />
      </div>
      {answers.length === 0 ? (
        <EmptyState icon={<Flag aria-hidden="true" />} title="Nothing is flagged here yet" body="Open an answer from Who turned in what and press Flag to share in class. It shows up here." />
      ) : (
        <FlaggedList answers={answers} back={`?flagged=${filter.id}`} />
      )}
    </div>
  );
}
