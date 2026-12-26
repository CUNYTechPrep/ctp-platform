import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { WeekItems, weekSummary } from "@/components/homework/week-list";
import { loadWeeks } from "@/lib/homework/fellow";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { weekParam } from "@/lib/homework/weeks";

type Props = { params: Promise<{ week: string }>; searchParams: Promise<Search> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Homework week ${weekParam((await params).week) ?? ""} | CTP Engineering Platform` };
}

export const dynamic = "force-dynamic";

export default async function HomeworkWeekPage({ params, searchParams }: Props) {
  const number = weekParam((await params).week);
  if (number === null) notFound();
  const { week, inSection, canWork } = await withHomeworkReader(`/homework/week/${number}`, async ({ session, place, inSection, canWork }, db) => {
    if (!place) notFound();
    const weeks = await loadWeeks(db, place, session.user.id, new Date(), !canWork);
    return { week: weeks.find((item) => item.week === number) ?? notFound(), inSection, canWork };
  }, firstOf((await searchParams).section));

  return (
    <div className="max-w-3xl">
      <Link href={`/homework${inSection}`} className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" /> All homework
      </Link>
      <PageHeader title={`Week ${week.week}`} description={weekSummary(week, canWork)} />
      <p className="mb-6 max-w-prose">
        For the interview problems, part of the code is already there and you write the rest, in TypeScript or Python, whichever you like. Your work saves as you go.
      </p>
      <WeekItems week={week} showProgress={canWork} inSection={inSection} />
    </div>
  );
}
