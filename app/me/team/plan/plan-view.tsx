import Link from "next/link";

import { ProjectLinks } from "@/components/ctp/project-links";
import { NorthStar } from "@/components/team-plan/north-star";
import { Button } from "@/components/ui/button";
import type { OwnSprint, SprintToRead, TeamSprintPage } from "@/lib/team-plan/sprints";

import { KeepSprint } from "@/components/team-plan/sprint-writer";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";
import { SprintOfTeam } from "./sprint-of-team";

const Sprints = ({ base, team: { sprints, sprint } }: { base: string; team: TeamSprintPage }) => <Choice label="Sprints" of={sprints.map((one) => ({ href: `${base}?sprint=${one}`, text: `Sprint ${one}`, here: one === sprint }))} />;

/** One sprint at a time, for everyone on the team: what they build, the form before the sprint, the work while it's on, and what's left of it after. */
export const OwnSprintPart = ({ team: { projectUrl, repoUrl, ...team } }: { team: OwnSprint & { projectUrl: string | null; repoUrl: string | null } }) => (
  <div className="grid gap-4">
    <NorthStar teamId={team.id} title={team.project || "Your project"} star={team.northStar} writes />
    <ProjectLinks team={team.name} projectUrl={projectUrl} repoUrl={repoUrl} />
    <SprintOfTeam team={team} own={{ people: team.people, standup: team.standup }} />
  </div>
);

/** The sprints to pick from. One address is for every team on the page, so it's only kept when they're all in the same one. */
export const OwnSprintPicks = ({ teams }: { teams: OwnSprint[] }) =>
  teams[0] && (
    <>
      {teams.every(({ sprint }) => sprint === teams[0]!.sprint) && <KeepSprint sprint={teams[0].sprint} />}
      <Sprints base="/me/team" team={teams[0]} />
    </>
  );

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
      {/* A project that nobody named yet goes by the team. */}
      <NorthStar teamId={team.id} title={team.project || team.name} star={team.northStar} />
      <Sprints base={`/me/teams/work/${team.id}`} team={team} />
      <SprintOfTeam team={team} reopens={team.reopens} />
    </DashboardFrame>
  );
}
