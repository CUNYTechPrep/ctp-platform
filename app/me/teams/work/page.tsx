import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { TeamsTabs } from "@/app/teaching/teams-tabs";
import { firstOf, type Search } from "@/lib/homework/page-access";
import { loadTeamsWeek } from "@/lib/team-notes/week";
import { takesNotes } from "@/lib/team-notes/service";

import { openNotes } from "./open-notes";
import { WorkView } from "./work-view";

export const metadata: Metadata = { title: "Teams this week | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** For the TAs, instructors and staff of a track: who's doing what, with the notes about each team. A fellow goes to the badges, which they may see. */
export default async function TeamsWeekPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const week = firstOf(search.week);
  const { data, userId } = await openNotes("/me/teams/work", async (db, reader, now) =>
    takesNotes(reader) ? { page: await loadTeamsWeek(db, reader, { section: firstOf(search.section) ?? null, week: week && /^\d{1,2}$/.test(week) ? Number(week) : null }, now) } : null,
  );
  if (!data) redirect("/me/teams");
  if (!data.page) notFound();
  return (
    <>
      <TeamsTabs current="/me/teams/work" board={data.page.work?.place.id} section={data.page.notes.section?.id} />
      <WorkView userId={userId} by={firstOf(search.by) === "worried" ? "worried" : "name"} open={firstOf(search.notes) === "open"} timelineOpen={firstOf(search.timeline) === "open"} span={firstOf(search.show) === "all" ? "all" : "near"} {...data.page} />
    </>
  );
}
