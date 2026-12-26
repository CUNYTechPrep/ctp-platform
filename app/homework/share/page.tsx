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
import { nextReview, REVIEWS } from "@/lib/homework/share-state";
import { currentWeek } from "@/lib/homework/weeks";

export const metadata: Metadata = { title: "Homework review | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

const ALL = "all";

// The answers flagged for one review class, to go through in class.
export default async function HomeworkSharePage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const picked = firstOf(search.review);
  const { sections, section, review, answers } = await withHomeworkReader("/homework/share", async ({ viewer }, db) => {
    const sections = await reviewSections(db, viewer);
    const wanted = firstOf(search.section);
    const section = wanted === undefined ? sections[0] : sections.find(({ slug }) => slug === wanted);
    if (!section) notFound();
    const review =
      picked === ALL
        ? null
        : picked === undefined
          ? nextReview(currentWeek(await db.classSession.findMany({ where: { sectionId: section.id }, select: { week: true, startsAt: true } }), new Date()))
          : (REVIEWS.find(({ week }) => String(week) === picked) ?? notFound());
    return { sections, section, review, answers: await loadFlagged(db, section, review) };
  });
  const link = (slug: string, which: string | number) => `/homework/share?section=${slug}&review=${which}`;
  const shown = review?.week ?? ALL;

  return (
    <div className="max-w-3xl">
      <Link href={`/homework/review?section=${section.slug}`} className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" /> Who turned in what
      </Link>
      <PageHeader title="Homework review" description={`${section.name}: ${review ? `Week ${review.week} goes over the ${review.name} of Weeks ${review.from} ${review.to === review.from + 1 ? "and" : "to"} ${review.to}.` : "everything that's flagged to share."}`} />
      <div className="mb-6 grid gap-3">
        {sections.length > 1 && <FilterLinks label="Section" options={sections.map(({ slug, name }) => ({ href: link(slug, shown), text: name, current: slug === section.slug }))} />}
        <FilterLinks label="Review" options={[...REVIEWS.map(({ week }) => ({ href: link(section.slug, week), text: `Week ${week}`, current: week === review?.week })), { href: link(section.slug, ALL), text: "All", current: review === null }]} />
      </div>
      {answers.length === 0 ? (
        <EmptyState icon={<Flag aria-hidden="true" />} title="Nothing is flagged here yet" body="Open an answer from the grid and press Flag to share. It shows up here." />
      ) : (
        <FlaggedList answers={answers} back={`?review=${shown}`} />
      )}
    </div>
  );
}
