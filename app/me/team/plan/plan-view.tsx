import Link from "next/link";

import { ProjectLinks } from "@/components/ctp/project-links";
import { NorthStar } from "@/components/team-plan/north-star";
import type { OwnSprint, SprintToRead, TeamSprintPage } from "@/lib/team-plan/sprints";

import { KeepSprint } from "@/components/team-plan/sprint-writer";

import { Choice } from "../../teams/choice";
import { SprintOfTeam } from "./sprint-of-team";

const Sprints = ({ base, team: { sprints, sprint }, kept = {} }: { base: string; team: TeamSprintPage; /** What else stays in the address. */ kept?: Record<string, string> }) => <Choice label="Sprints" of={sprints.map((one) => ({ href: `${base}?${new URLSearchParams({ sprint: String(one), ...kept })}`, text: `Sprint ${one}`, here: one === sprint }))} />;

/** One sprint at a time, for everyone on the team: what they build, the form before the sprint, the work while it's on, and what's left of it after. */
export const OwnSprintPart = ({ team: { projectUrl, repoUrl, repoLabels, ...team }, several }: { team: OwnSprint & { projectUrl: string | null; repoUrl: string | null; repoLabels?: string[] }; /** They plan with more than one team. */ several: boolean }) => (
  <div className="grid gap-4">
    <NorthStar teamId={team.id} title={team.project || "Your project"} star={team.northStar} writes />
    <ProjectLinks team={team.name} projectUrl={projectUrl} repoUrl={repoUrl} />
    <SprintOfTeam team={team} own={{ people: team.people, standup: team.standup, labels: repoLabels, several }} />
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
export const PlanToRead = ({ team, kept }: { team: SprintToRead; /** Of the page they came from, so the way back is the same from every sprint. */ kept?: Record<string, string> }) => (
  <>
    {/* A project that nobody named yet goes by the team. */}
    <NorthStar teamId={team.id} title={team.project || team.name} star={team.northStar} />
    <Sprints base={`/me/teams/work/${team.id}`} team={team} kept={kept} />
    {team.later.some(({ written }) => written) && (
      <p className="text-sm text-muted-foreground">
        The team wrote something for later:{" "}
        {team.later.filter(({ written }) => written).map(({ sprint }, at) => <span key={sprint}>{at > 0 && ", "}<Link href={`/me/teams/work/${team.id}?${new URLSearchParams({ sprint: String(sprint), ...kept })}`} className="text-link underline underline-offset-4">Sprint {sprint}</Link></span>)}
      </p>
    )}
    <SprintOfTeam team={team} reopens={team.reopens} />
  </>
);
