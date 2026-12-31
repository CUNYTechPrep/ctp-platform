import { notFound, redirect } from "next/navigation";

import { loadTeamNotes } from "@/lib/team-notes/service";

import { openNotes } from "../../../me/teams/work/open-notes";

export const dynamic = "force-dynamic";

/** They're on the team's own page now. Someone who signs in first comes back here, so the notes are open then too. */
export default async function OldNotesOfATeamPage({ params }: { params: Promise<{ team: string }> }) {
  const { team } = await params;
  const { data } = await openNotes(`/teaching/team-notes/${encodeURIComponent(team)}`, (db, reader, now) => loadTeamNotes(db, reader, team, now));
  if (!data) notFound();
  redirect(`/me/teams/work/${encodeURIComponent(team)}?notes=open`);
}
