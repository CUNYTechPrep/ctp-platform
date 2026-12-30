import Link from "next/link";

import { NorthStar } from "@/components/team-plan/north-star";
import { Button } from "@/components/ui/button";
import type { OwnSprint, SprintToRead, TeamSprintPage } from "@/lib/team-plan/sprints";

import { KeepSprint } from "@/components/team-plan/sprint-writer";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";
import { SprintOfTeam } from "./sprint-of-team";

const Sprints = ({ base, team: { sprints, sprint } }: { base: string; team: TeamSprintPage }) => <Choice label="Sprints" of={sprints.map((one) => ({ href: `${base}?sprint=${one}`, text: `Sprint ${one}`, here: one === sprint }))} />;

/** What they build and their North Star, above every sprint. A project that nobody named yet goes by the team. */
const Project = ({ team: { id, name, project, northStar }, writes, names }: { team: TeamSprintPage; writes: boolean; /** They're on several teams, or read another's. */ names: boolean }) => (
  <NorthStar teamId={id} title={project === "" ? name : names ? `${name}: ${project}` : project} star={northStar} writes={writes} />
);

/** One sprint at a time, for everyone on the team: the form before it, the work while it's on, and what's left of it after. */
export function OwnPlanView({ frame, teams, brainstorm = false }: { frame: DashboardFrameProps; teams: OwnSprint[]; /** One of them has Brainstorm. */ brainstorm?: boolean }) {
  return (
    <DashboardFrame
      {...frame}
      title="Team plan"
      description="Plan the sprint with your team, see how it's going, and look back at the end. The TPM leads."
      back={{ href: "/me/team", text: "Your team" }}
      actions={brainstorm && <Button asChild variant="outline"><Link href="/me/team/brainstorm">Brainstorm</Link></Button>}
      who="Your team, and the TAs, instructors and staff of your track. It's about the team, and nobody gets a score from it. CTP staff can see in the audit log who changed a role, and who finished a sprint or opened it again."
    >
      {teams.length === 1 && <Project team={teams[0]!} writes names={false} />}
      {/* One address is for every team on the page, so not when they're in different sprints. */}
      {teams[0] && teams.every(({ sprint }) => sprint === teams[0]!.sprint) && <KeepSprint sprint={teams[0].sprint} />}
      {teams[0] && <Sprints base="/me/team/plan" team={teams[0]} />}
      {teams.map((team) => (
        // By sprint too, so what's typed about one never lands in the boxes of another.
        <div key={`${team.id} ${team.sprint}`} className="grid gap-4">
          {teams.length > 1 && <Project team={team} writes names />}
          <SprintOfTeam team={team} own={{ people: team.people, standup: team.standup }} />
        </div>
      ))}
    </DashboardFrame>
  );
}

/** The same page of one team, for a TA, an instructor or staff. Nothing on it can be changed, except that the staff of the track open a finished sprint again. */
export function PlanToReadView({ frame, team }: { frame: DashboardFrameProps; team: SprintToRead }) {
  return (
    <DashboardFrame
      {...frame}
      title={`Plan of ${team.name}`}
      description={team.cohort}
      back={{ href: "/me/teams/work", text: "Who's doing what" }}
      actions={team.notesHere && <Button asChild variant="outline"><Link href={`/teaching/team-notes/${encodeURIComponent(team.id)}`}>Notes about the team</Link></Button>}
      who="The team sees the same page, and so do the TAs, instructors and staff of its track."
    >
      <Project team={team} writes={false} names={false} />
      <Sprints base={`/me/teams/work/${team.id}`} team={team} />
      <SprintOfTeam team={team} reopens={team.reopens} />
    </DashboardFrame>
  );
}
