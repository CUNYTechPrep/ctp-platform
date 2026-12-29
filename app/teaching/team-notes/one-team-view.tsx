import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { NoteList, WorryLine } from "@/components/team-notes/notes-to-read";
import type { OneTeamsNotes } from "@/lib/team-notes/service";

import { STAFF_ONLY } from "./notes-view";

/** Every week's notes about one team, the newest first. */
export function OneTeamView({ team: { name, sectionId, notes } }: { team: OneTeamsNotes }) {
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeader back={{ href: `/teaching/team-notes${sectionId ? `?section=${encodeURIComponent(sectionId)}` : ""}`, text: "Team notes" }} title={`Notes about ${name}`} description="This semester, the newest first." className="pb-0" />
      <p className="max-w-prose text-muted-foreground">{STAFF_ONLY}</p>
      <WorryLine notes={notes} team={name} />
      {notes.length > 0 ? <NoteList notes={notes} /> : <EmptyState title="No notes yet" body="They're here once someone writes the first one." />}
    </div>
  );
}
