import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { ProjectLinks } from "@/components/ctp/project-links";
import { AllBadges } from "@/components/team-badges/team-badges";
import { Button } from "@/components/ui/button";
import type { TeamProgress } from "@/lib/team-badges/service";
import { TEAM_BADGES } from "@/lib/team-badges/sets";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { LinkedTeamsCard } from "./linked-teams-card";
import { MilestoneCard } from "./milestone-card";
import { PeopleCard } from "./people-card";
import { SharedLine } from "./shared-line";

/** The teams someone is on, for the people on them: what's planned, who does what, and what the team earned. */
export function TeamView({ frame, teams, brainstorm = false }: { frame: DashboardFrameProps; teams: TeamProgress[]; /** One of them has Brainstorm. */ brainstorm?: boolean }) {
  const only = teams.length === 1 ? teams[0]! : null;
  return (
    <DashboardFrame
      {...frame}
      title={only ? only.name : "Your teams"}
      description={only ? [only.project, only.cohort].filter(Boolean).join(". ") : undefined}
      actions={
        teams.some(({ plansHere, noProject }) => plansHere && !noProject) && (
          <>
            <Button asChild variant="outline"><Link href="/me/team/plan">Team plan</Link></Button>
            {brainstorm && <Button asChild variant="outline"><Link href="/me/team/brainstorm">Brainstorm</Link></Button>}
          </>
        )
      }
      who={
        <>
          Your team sees your GitHub work and whether your homework is done, never the homework itself.{" "}
          <Link href="/docs/your-team#what-teammates-see-of-your-homework" className="text-link underline underline-offset-4">What teammates see</Link>
        </>
      }
    >
      {teams.map((team) => {
        // With one team its name is the title of the page.
        const of = only ? "" : ` of ${team.name}`;
        const parts = (
          <>
            <ProjectLinks team={team.name} projectUrl={team.projectUrl} repoUrl={team.repoUrl} />
            {team.shared && <SharedLine shared={team.shared} timeline={team.plansHere} />}
            <MilestoneCard team={team} of={of} />
            <PeopleCard team={team} of={of} />
            <LinkedTeamsCard team={team} of={of} />
            <AdvancementCard id={`badges-${team.id}`} title={`Team badges${of}`} who="Everyone who can open Sprint recap">
              {team.badges.length === 0 ? <p className="text-muted-foreground">{team.noProject ? "None yet. The first one comes when everyone is done with a week's homework." : "None yet. The first one comes when the team finishes a week's milestone, or everyone is done with a week's homework."}</p> : <AllBadges set={TEAM_BADGES[team.track]!} team={team.name} badges={team.badges} streak={team.streak} />}
            </AdvancementCard>
          </>
        );
        return only ? (
          <div key={team.id} className="grid gap-8">{parts}</div>
        ) : (
          <section key={team.id} aria-label={team.name} className="grid gap-8">
            <p className="font-heading text-2xl font-semibold">{team.name}<span className="block font-sans text-base font-normal text-muted-foreground">{[team.project, team.cohort].filter(Boolean).join(". ")}</span></p>
            {parts}
          </section>
        );
      })}
    </DashboardFrame>
  );
}
