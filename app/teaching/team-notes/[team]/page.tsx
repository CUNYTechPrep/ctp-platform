import type { Metadata } from "next";

import { loadTeamNotes } from "@/lib/team-notes/service";

import { openNotes } from "../open-notes";
import { OneTeamView } from "../one-team-view";

export const metadata: Metadata = { title: "Notes about a team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** Everything written about one team this semester. */
export default async function OneTeamsNotesPage({ params }: { params: Promise<{ team: string }> }) {
  const { team } = await params;
  const { data } = await openNotes(`/teaching/team-notes/${encodeURIComponent(team)}`, (db, reader, now) => loadTeamNotes(db, reader, team, now));
  return <OneTeamView team={data} />;
}
