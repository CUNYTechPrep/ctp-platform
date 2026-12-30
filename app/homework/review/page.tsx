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
import { fellowAddresses } from "@/lib/people/private-page";

export const metadata: Metadata = { title: "Who turned in what | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** Without a week in the address it's this week. Every week has an address of its own. */
const link = (section: string, week: number | "all" | "this") => `/homework/review?section=${section}${week === "this" ? "" : `&week=${week}`}`;

export default async function HomeworkReviewPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const picked = firstOf(search.week) ?? "";
  const wanted = picked === "all" ? picked : (weekParam(picked) ?? "this");
  const { sections, grid, flagged, pages, ownHomework } = await withHomeworkReader("/homework/review", async ({ session, viewer, canWork }, db) => {
    const sections = await reviewSections(db, viewer);
    const slug = firstOf(search.section);
    const section = slug === undefined ? sections[0] : sections.find((one) => one.slug === slug);
    if (!section) notFound();
    const [grid, flagged] = await Promise.all([loadSectionGrid(db, section, wanted === "all" ? null : wanted, new Date(), viewer), countFlagged(db, section)]);
    // Someone who left can be in another track now, so their name has no link.
    const here = grid.rows.flatMap(({ memberId, userId, left }) => (userId && !left ? [{ memberId, userId }] : []));
    const addresses = await fellowAddresses(db, session.user, here.map(({ userId }) => userId), new Date());
    return { sections, grid, flagged, ownHomework: canWork, pages: new Map(here.flatMap(({ memberId, userId }) => { const to = addresses.get(userId); return to ? [[memberId, to] as const] : []; })) };
  });
  const { section, weeks, week, columns, rows, excuses } = grid;
  const fellows = rows.filter(({ left }) => !left).length;

  return (
    <div data-folds-menu>
      <PageHeader
        title="Who turned in what"
        description={`${section.name}: ${fellows} ${fellows === 1 ? "fellow" : "fellows"}. Open a cell to read the work, or a name for all of theirs.`}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={`/homework/share?section=${section.slug}`}>Flagged to share ({flagged})</Link>
            </Button>
            {/* Theirs is on that page when they're a fellow too. */}
            {!ownHomework && (
              <Button asChild variant="outline">
                <Link href={`/homework?section=${section.slug}`}>What fellows see</Link>
              </Button>
            )}
          </>
        }
      />
      <div className="mb-4 grid gap-3">
        {sections.length > 1 && <FilterLinks label="Section" options={sections.map(({ slug, name }) => ({ href: link(slug, wanted), text: name, current: slug === section.slug }))} />}
        {weeks.length > 1 && <FilterLinks label="Week" options={[{ href: link(section.slug, "all"), text: "All", current: week === null }, ...weeks.map((number) => ({ href: link(section.slug, number), text: String(number), current: number === week }))]} />}
      </div>
      <ExcuseRequests requests={excuses} />
      {rows.length === 0 || columns.length === 0 ? (
        <EmptyState icon={<Users aria-hidden="true" />} title={rows.length === 0 ? "Nobody is in this section yet" : "Nothing is out for this week"} body={rows.length === 0 ? "Fellows show up here once they're added to the section." : "Homework shows up here once it's published."} />
      ) : (
        <SectionGrid grid={grid} pages={pages} />
      )}
    </div>
  );
}
