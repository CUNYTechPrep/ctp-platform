import Link from "next/link";

import { ProjectLinks } from "@/components/ctp/project-links";
import { NorthStar } from "@/components/team-plan/north-star";
import type { OwnSprint, SprintToRead, TeamSprintPage } from "@/lib/team-plan/sprints";

import { KeepSprint } from "@/components/team-plan/sprint-writer";

import { Choice } from "../teams/choice";
import { SprintOfTeam } from "./sprint-of-team";

/** The sprints to pick from. The one that's on says so, so it's easy to come back to. */
export const Sprints = ({ base, team: { sprints, sprint, opens }, kept = {} }: { base: string; team: Pick<TeamSprintPage, "sprints" | "sprint" | "opens">; /** What else stays in the address. */ kept?: Record<string, string> }) => <Choice label="Sprints" of={sprints.map((one) => ({ href: `${base}?${new URLSearchParams({ sprint: String(one), ...kept })}`, text: one === opens.now ? `Sprint ${one} (now)` : `Sprint ${one}`, here: one === sprint }))} />;

/** One sprint at a time, for everyone on the team: what they build next to where the sprint is, and then its issues. */
export const OwnSprintPart = ({ team, projectUrl, repoUrl, repoLabels, several }: { team: OwnSprint; projectUrl: string | null; repoUrl: string | null; repoLabels?: string[]; /** They plan with more than one team. */ several: boolean }) => (
  <>
    <KeepSprint sprint={team.sprint} />
    {/* By sprint too, so what's typed about one never lands in the boxes of another. */}
    <SprintOfTeam
      key={`${team.id} ${team.sprint}`}
      team={team}
      own={{ people: team.people, labels: repoLabels, several }}
      beside={
        <div className="grid min-w-0 content-start rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6">
          <NorthStar teamId={team.id} title={team.project || "Your project"} star={team.northStar} writes links={<ProjectLinks team={team.name} projectUrl={projectUrl} repoUrl={repoUrl} />} />
        </div>
      }
    />
  </>
);

/** The same page of one team, for a TA, an instructor or staff. Nothing on it can be changed, except that the staff of the track open a finished sprint again. */
export const PlanToRead = ({ team, kept, base = `/me/teams/work/${team.id}`, picks = true }: { team: SprintToRead; /** Of the page they came from, so the way back is the same from every sprint. */ kept?: Record<string, string>; /** The page it's on. */ base?: string; /** The sprints to pick from are here, and not above it. */ picks?: boolean }) => (
  <>
    {/* A project that nobody named yet goes by the team. */}
    <NorthStar teamId={team.id} title={team.project || team.name} star={team.northStar} />
    {picks && <Sprints base={base} team={team} kept={kept} />}
    {team.later.some(({ written }) => written) && (
      <p className="text-sm text-muted-foreground">
        The team wrote something for later:{" "}
        {team.later.filter(({ written }) => written).map(({ sprint }, at) => <span key={sprint}>{at > 0 && ", "}<Link href={`${base}?${new URLSearchParams({ sprint: String(sprint), ...kept })}`} className="text-link underline underline-offset-4">Sprint {sprint}</Link></span>)}
      </p>
    )}
    <SprintOfTeam team={team} reopens={team.reopens} />
  </>
);
