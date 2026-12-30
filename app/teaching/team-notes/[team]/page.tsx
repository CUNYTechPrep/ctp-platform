import { notFound, redirect } from "next/navigation";

import { loadTeamNotes } from "@/lib/team-notes/service";

import { openNotes } from "../../../me/teams/work/open-notes";

export const dynamic = "force-dynamic";

/** They're on the team's own page now. */
export default async function OldNotesOfATeamPage({ params }: { params: Promise<{ team: string }> }) {
  const { team } = await params;
  const path = `/me/teams/work/${encodeURIComponent(team)}`;
  const { data } = await openNotes(path, (db, reader, now) => loadTeamNotes(db, reader, team, now));
  if (!data) notFound();
  redirect(`${path}?notes=open`);
}
