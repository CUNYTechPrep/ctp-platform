import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { ProjectLinks } from "@/components/ctp/project-links";
import { TeamFromCard } from "@/components/pitches/team-from";
import { AllBadges } from "@/components/team-badges/team-badges";
import { Button } from "@/components/ui/button";
import type { TeamProgress } from "@/lib/team-badges/service";
import { TEAM_BADGES } from "@/lib/team-badges/sets";
import type { SharedTimeline } from "@/lib/team-plan/load-timeline";
import type { OwnSprint } from "@/lib/team-plan/sprints";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { AppPart, type TimelineShown } from "./app-part";
import { HelpPart } from "./help-part";
import { MilestoneCard } from "./milestone-card";
import { PeopleCard } from "./people-card";
import { OwnSprintPart, OwnSprintPicks } from "./plan/plan-view";

const CLOSED: TimelineShown = { open: false, span: "near", address: (span) => `/me/team?timeline=open${span === "all" ? "&show=all" : ""}` };

/** The teams someone is on, for the people on them: the app it's part of in one line, then the sprint, who's on the team, the teams it helps and what it earned. */
export function TeamView({ frame, teams, sprints = [], timelines = [], timeline = CLOSED, brainstorm = false }: { frame: DashboardFrameProps; teams: TeamProgress[]; /** The ones that plan here. */ sprints?: OwnSprint[]; /** The ones whose app has other teams that plan here. */ timelines?: SharedTimeline[]; timeline?: TimelineShown; /** One of them has Brainstorm. */ brainstorm?: boolean }) {
  const only = teams.length === 1 ? teams[0]! : null;
  const plans = (id: string) => sprints.find((sprint) => sprint.id === id);
  const about = ({ id, project, from, cohort }: TeamProgress) => [!plans(id) && (project || from?.title), cohort].filter(Boolean).join(". ");
  return (
    <DashboardFrame
      {...frame}
      title={only ? only.name : "Your teams"}
      description={only ? about(only) : undefined}
      actions={
        brainstorm && <Button asChild variant="outline"><Link href="/me/team/brainstorm">Brainstorm</Link></Button>
      }
      who={
        <>
          {sprints.length > 0 && "Your team, and the TAs, instructors and staff of your track. The plan is about the team, and nobody gets a score from it. CTP staff can see in the audit log who changed a role, and who finished a sprint or opened it again. "}
          Your team sees your GitHub work and whether your homework is done, never the homework itself.{" "}
          <Link href="/docs/your-team#what-teammates-see-of-your-homework" className="text-link underline underline-offset-4">What teammates see</Link>
        </>
      }
    >
      <OwnSprintPicks teams={sprints} />
      {teams.map((team) => {
        // With one team its name is the title of the page.
        const of = only ? "" : ` of ${team.name}`;
        const sprint = plans(team.id);
        // A sprint that's on has the features of its weeks already.
        const above = sprint?.stage === "progress" && sprint.work !== null && team.milestone !== null && sprint.weeks.includes(team.milestone.week);
        // It's what a new team reads first. Later it's there to look back at.
        const from = team.from && <TeamFromCard id={team.id} of={of} from={team.from} started={team.project !== ""} />;
        const parts = (
          <>
            {team.app && <AppPart id={team.id} app={team.app} timeline={timelines.find(({ teamId }) => teamId === team.id)} shown={timeline} only={only !== null} />}
            {team.project === "" && from}
            {/* By sprint too, so what's typed about one never lands in the boxes of another. */}
            {sprint ? <OwnSprintPart key={`${sprint.id} ${sprint.sprint}`} team={{ ...sprint, project: sprint.project || (team.from?.title ?? ""), projectUrl: team.projectUrl, repoUrl: team.repoUrl, repoLabels: team.repoLabels }} several={sprints.length > 1} /> : <ProjectLinks team={team.name} projectUrl={team.projectUrl} repoUrl={team.repoUrl} />}
            {!sprint && (team.noProject ? <p>There&apos;s no sprint plan here, because this team isn&apos;t building a project.</p> : !team.plansHere && <p>This team plans its sprints somewhere else, so there&apos;s no plan here.</p>)}
            {!above && <MilestoneCard team={team} of={of} />}
            <PeopleCard team={team} of={of} besideAnother={sprint !== undefined && (sprint.stage !== "progress" || sprint.over)} />
            {team.project !== "" && from}
            <HelpPart team={team} of={of} />
            <AdvancementCard id={`badges-${team.id}`} title={`Team badges${of}`} who="Everyone who can open Sprint recap">
              {team.badges.length === 0 ? <p className="text-muted-foreground">{team.noProject || sprint?.partner ? "None yet. The first one comes when everyone is done with a week's homework." : "None yet. The first one comes when the team finishes a week's milestone, or everyone is done with a week's homework."}</p> : <AllBadges set={TEAM_BADGES[team.track]!} team={team.name} badges={team.badges} streak={team.streak} />}
            </AdvancementCard>
          </>
        );
        return only ? (
          <div key={team.id} className="grid gap-8">{parts}</div>
        ) : (
          <section key={team.id} aria-label={team.name} className="grid gap-8">
            <p className="font-heading text-2xl font-semibold">{team.name}<span className="block font-sans text-base font-normal text-muted-foreground">{about(team)}</span></p>
            {parts}
          </section>
        );
      })}
    </DashboardFrame>
  );
}
