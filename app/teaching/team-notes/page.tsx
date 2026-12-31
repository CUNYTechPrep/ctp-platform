import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { firstOf, type Search } from "@/lib/homework/page-access";

export const dynamic = "force-dynamic";

/** The notes are on the page of the week now, which decides who may open it. An old link keeps its section and week, with the notes open. */
export default async function OldTeamNotesPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireUser("/teaching/team-notes");
  const search = await searchParams;
  const kept = ["section", "week", "by"].flatMap((name) => { const value = firstOf(search[name]); return value ? [[name, value]] : []; });
  redirect(`/me/teams/work?${new URLSearchParams([...kept, ["notes", "open"]])}`);
}
