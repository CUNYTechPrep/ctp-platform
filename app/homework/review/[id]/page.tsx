import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { loadReviewedWork } from "@/lib/homework/review";
import { FLAG_FILTERS } from "@/lib/homework/share-state";
import { loadSolution } from "@/lib/homework/solutions";
import { weekHref } from "@/lib/homework/weeks";

import { WorkView } from "./work-view";

export const metadata: Metadata = { title: "A fellow's homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function HomeworkSubmissionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const { id } = await params;
  // Set when they came from the list of flagged answers.
  const flagged = firstOf((await searchParams).flagged);
  const work = await withHomeworkReader(`/homework/review/${encodeURIComponent(id)}`, async ({ viewer, canWork }, db) => {
    const work = (await loadReviewedWork(db, viewer, id, new Date())) ?? notFound();
    return { ...work, canWork, solution: work.own ? null : await loadSolution(db, viewer, work.versionId) };
  });

  // The other pages show the newest cohort, so older work has nothing to go back to.
  const fromList = !work.own && work.sectionSlug && FLAG_FILTERS.some(({ id: filter }) => filter === flagged);
  const back = work.closedId ? { href: `/admin/people/closed/${encodeURIComponent(work.closedId)}`, text: "What's kept of this account" } : !work.current ? null : fromList ? { href: `/homework/share?section=${work.sectionSlug}&kind=${flagged}`, text: "Flagged to share" } : work.own && !work.canWork ? { href: "/me#homework-feed", text: "Your dashboard" } : work.own ? { href: weekHref(work.week), text: `Week ${work.week}` } : work.sectionSlug ? { href: `/homework/review?section=${work.sectionSlug}&week=${work.week}`, text: `Week ${work.week}, whole section` } : { href: "/homework/review", text: "Who turned in what" };

  return <WorkView submissionId={id} work={work} solution={work.solution?.solution ?? null} back={back} keep={fromList ? `?flagged=${flagged}` : ""} />;
}
