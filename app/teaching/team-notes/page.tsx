import type { Metadata } from "next";

import { TeamsTabs } from "@/app/teaching/teams-tabs";
import { firstOf, type Search } from "@/lib/homework/page-access";
import { loadNotesPage } from "@/lib/team-notes/service";

import { NotesView } from "./notes-view";
import { openNotes } from "./open-notes";

export const metadata: Metadata = { title: "Team notes | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** For the TAs, the instructors and the staff of a track. For anyone else there's no such page. */
export default async function TeamNotesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const week = firstOf(search.week);
  const { data, userId } = await openNotes("/teaching/team-notes", (db, reader, now) => loadNotesPage(db, reader, { section: firstOf(search.section) ?? null, week: week && /^\d{1,2}$/.test(week) ? Number(week) : null }, now));
  return (
    <>
      <TeamsTabs current="/teaching/team-notes" />
      <NotesView page={data} userId={userId} by={firstOf(search.by) === "worried" ? "worried" : "name"} />
    </>
  );
}
