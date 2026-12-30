import type { Who } from "@/lib/permissions";
import { TERM_LABELS } from "@/lib/semesters";
import type { TeamsPage } from "@/lib/teams/service";

import { CohortFrame } from "../cohort-frame";
import { SemesterSwitch } from "../semester-switch";
import { SharedProjects } from "./shared-projects";
import { TeamDialog } from "./team-dialog";
import { TeamsByTrack } from "./teams-by-track";

/** The teams of one cohort, by track. Whoever looks after a track changes its teams. */
export function TeamsView({ page, actor }: { page: TeamsPage; /** The one who looks. */ actor: Who }) {
  const { cohort, term, running, teams, mine } = page;
  return (
    <CohortFrame
      cohort={cohort}
      actor={actor}
      current="/teams"
      term={term}
      title={`Teams of ${cohort.name}`}
      description="Who builds which project together. The staff and the instructors of a track change its teams, and fellows see their own on their dashboard."
      actions={mine.length > 0 && <TeamDialog page={page} team={null} />}
    >
      <SemesterSwitch path={`/admin/cohorts/${cohort.slug}/teams`} term={term} running={running} />
      {teams.length === 0 && <p className="text-muted-foreground">There are no teams in {TERM_LABELS[term].toLowerCase()} yet.</p>}
      <SharedProjects page={page} />
      <TeamsByTrack page={page} />
    </CohortFrame>
  );
}

