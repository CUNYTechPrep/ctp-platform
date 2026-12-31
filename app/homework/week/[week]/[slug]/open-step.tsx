import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import type { StepProps } from "@/components/pitches/use-ranking";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { loadProblem, type Problem } from "@/lib/homework/fellow";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";
import { weekHref, weekParam } from "@/lib/homework/weeks";
import { dateInWords, datesInWords, untilOf, type PitchPage } from "@/lib/pitches/rules";
import { loadPitchPage } from "@/lib/pitches/service";
import { stepHref, type Step } from "@/lib/pitches/steps";

export type StepPage = { params: Promise<{ week: string; slug: string }>; searchParams: Promise<Search> };

/** For staff, whose section this is. */
export const LooksAt = ({ sectionName, children }: { sectionName: string; children?: ReactNode }) => (
  <Alert>
    <AlertDescription>This is what the {sectionName} section sees. You can try things out, and no work is saved.{children}</AlertDescription>
  </Alert>
);

/** What every step gets. The dates are in words here already, so the page says the same on the server and in the browser. */
export function stepProps({ problem, first, userId, inSection, pickedSection, canWork }: { problem: Problem; first: PitchPage; userId: string; inSection: string; pickedSection: string | undefined; canWork: boolean }, now: Date): Omit<StepProps, "excused"> {
  const until = untilOf(first);
  return {
    flow: { week: problem.week, slug: problem.slug, inSection },
    title: problem.title,
    itemId: problem.itemId,
    userId,
    first,
    dates: { both: datesInWords(until, now), votes: dateInWords("Rankings", until.votes, now) },
    weekHref: weekHref(problem.week, pickedSection),
    looking: !canWork,
  };
}

/** Opens one of the steps after the first, for whoever may open the homework itself. A step that staff don't have goes to the one before it. */
export async function openStep(step: Exclude<Step, "pitch">, { params, searchParams }: StepPage) {
  const { week: weekText, slug } = await params;
  const search = await searchParams;
  const week = weekParam(weekText);
  if (week === null || !/^[a-z0-9-]+$/.test(slug)) notFound();
  const { sectionName, ...opened } = await withHomeworkReader(`/homework/week/${week}/${slug}/${step}`, async ({ session, place, inSection, canWork }, db) => {
    if (!place) notFound();
    const [userId, now] = [session.user.id, new Date()];
    const problem = (await loadProblem(db, place, userId, week, slug, !canWork)) ?? notFound();
    if (problem.kind !== "PITCH") notFound();
    const first = await loadPitchPage(db, { place, userId, itemId: problem.itemId, looking: !canWork }, now);
    return { problem, first, userId, inSection, pickedSection: inSection ? place.sectionSlug : undefined, canWork, sectionName: place.sectionName };
  }, firstOf(search.section));
  // Staff have nothing to rank here, so they read what a fellow can.
  if (!opened.canWork && step !== "read") redirect(stepHref({ week, slug, inSection: opened.inSection }, "read"));
  const props: StepProps = { ...stepProps(opened, new Date()), excused: opened.problem.excuse !== null };
  // Nothing typed here stays on the page when someone else signs in.
  return { key: `${opened.userId} ${opened.problem.itemId}`, props, show: firstOf(search.show), over: opened.canWork ? null : <LooksAt sectionName={sectionName} /> };
}
