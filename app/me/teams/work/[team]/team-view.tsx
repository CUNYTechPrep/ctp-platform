import { AdvancementCard, More } from "@/components/advancement/card";
import { EmptyState } from "@/components/ctp/empty-state";
import { NoteList, WorryLine } from "@/components/team-notes/notes-to-read";
import type { OneTeamsNotes } from "@/lib/team-notes/service";
import type { SprintToRead } from "@/lib/team-plan/sprints";

import { DashboardFrame } from "../../../dashboard-frame";
import { PlanToRead } from "../../../sprint/plan-view";

export const NOTES_ARE_FOR = "Only the TAs, instructors and staff of this track see the notes. Fellows never do, and they aren't sent to any AI.";

/** Every week's notes, the newest first. */
const Notes = ({ of: { name, notes } }: { of: OneTeamsNotes }) => (
  <>
    <WorryLine notes={notes} team={name} />
    {notes.length > 0 ? <NoteList notes={notes} /> : <EmptyState title="No notes yet" body="They're here once someone writes the first one." />}
  </>
);

/** A team that plans on the platform has its sprints here, and the notes folded above them. For any other team it's only the notes. */
export function TeamView({ section: cameFrom, from, worried = false, sprint, notes, open = false }: { /** The section and week of the page they came from, and whether the most worried were first there. */ section?: string; from?: string; worried?: boolean; sprint: SprintToRead | null; notes: OneTeamsNotes | null; /** The notes are open from the start. */ open?: boolean }) {
  const section = cameFrom ?? notes?.sectionId;
  const way: Record<string, string> = { ...(worried && { by: "worried" }), ...(open && { notes: "open" }) };
  const about: Record<string, string> = section ? { section } : {};
  return (
    <DashboardFrame
      pages={[]}
      current="/me/teams"
      title={(sprint ?? notes)!.name}
      description={sprint?.cohort}
      back={{ href: `/me/teams/work?${new URLSearchParams({ ...about, ...(from && { week: from }), ...way })}#team-${encodeURIComponent((sprint ?? notes)!.id)}`, text: "Teams this week" }}
      who={sprint ? "The team sees its sprints too, and so do the TAs, instructors and staff of its track. Other teams only see the goal, the roles and, in a public repo, the issues." : NOTES_ARE_FOR}
    >
      {sprint && notes && (
        <AdvancementCard id="notes" title="Team notes" who={NOTES_ARE_FOR}>
          {notes.notes.length === 0 ? <p>No notes yet.</p> : <More text={notes.notes.length === 1 ? "The 1 note about this team" : `All ${notes.notes.length} notes about this team`} open={open}><Notes of={notes} /></More>}
        </AdvancementCard>
      )}
      {sprint ? <PlanToRead team={sprint} kept={{ ...about, ...(from && { from }), ...way }} /> : <Notes of={notes!} />}
    </DashboardFrame>
  );
}
