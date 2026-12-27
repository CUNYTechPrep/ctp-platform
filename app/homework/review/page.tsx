import type { Metadata } from "next";
import { Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { ExcuseRequests } from "@/components/homework/excuse-requests";
import { FilterLinks } from "@/components/homework/filter-links";
import { SectionGrid } from "@/components/homework/section-grid";
import { Button } from "@/components/ui/button";
import { reviewSections } from "@/lib/homework/access";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { loadSectionGrid } from "@/lib/homework/review";
import { countFlagged } from "@/lib/homework/share";
import { weekParam } from "@/lib/homework/weeks";

export const metadata: Metadata = { title: "Who turned in what | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

const link = (section: string, week: number | null) => `/homework/review?section=${section}${week === null ? "" : `&week=${week}`}`;

export default async function HomeworkReviewPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const week = weekParam(firstOf(search.week) ?? "");
  const { sections, grid, flagged } = await withHomeworkReader("/homework/review", async ({ viewer }, db) => {
    const sections = await reviewSections(db, viewer);
    const wanted = firstOf(search.section);
    const section = wanted === undefined ? sections[0] : sections.find(({ slug }) => slug === wanted);
    if (!section) notFound();
    const [grid, flagged] = await Promise.all([loadSectionGrid(db, section, week, new Date()), countFlagged(db, section)]);
    return { sections, grid, flagged };
  });
  const { section, weeks, columns, rows, excuses } = grid;
  const fellows = rows.filter(({ left }) => !left).length;

  return (
    <div>
      <PageHeader
        title="Who turned in what"
        description={`${section.name}: ${fellows} ${fellows === 1 ? "fellow" : "fellows"}. Open a cell to read the work.`}
        actions={
          <Button asChild variant="outline">
            <Link href={`/homework/share?section=${section.slug}`}>Flagged to share ({flagged})</Link>
          </Button>
        }
      />
      <div className="mb-4 grid gap-3">
        {sections.length > 1 && <FilterLinks label="Section" options={sections.map(({ slug, name }) => ({ href: link(slug, week), text: name, current: slug === section.slug }))} />}
        {weeks.length > 1 && <FilterLinks label="Week" options={[{ href: link(section.slug, null), text: "All", current: week === null }, ...weeks.map((number) => ({ href: link(section.slug, number), text: String(number), current: number === week }))]} />}
      </div>
      <ExcuseRequests requests={excuses} />
      {rows.length === 0 || columns.length === 0 ? (
        <EmptyState icon={<Users aria-hidden="true" />} title={rows.length === 0 ? "Nobody is in this section yet" : "Nothing is out for this week"} body={rows.length === 0 ? "Fellows show up here once they're added to the section." : "Homework shows up here once it's published."} />
      ) : (
        <SectionGrid grid={grid} />
      )}
    </div>
  );
}
