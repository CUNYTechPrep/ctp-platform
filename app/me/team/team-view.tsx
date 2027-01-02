import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard, READING } from "@/components/advancement/card";
import { PageTabs } from "@/components/ctp/page-tabs";
import { ProjectLinks } from "@/components/ctp/project-links";
import { TeamFromCard } from "@/components/pitches/team-from";
import { AllBadges } from "@/components/team-badges/team-badges";
import type { TeamProgress } from "@/lib/team-badges/service";
import { TEAM_BADGES } from "@/lib/team-badges/sets";
import type { SharedTimeline } from "@/lib/team-plan/load-timeline";
import type { Span } from "@/lib/team-plan/timeline";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { Choice } from "../teams/choice";
import { AppPart } from "./app-part";
import { HelpPart } from "./help-part";
import { MilestoneCard } from "./milestone-card";
import { PeopleCard } from "./people-card";

const LINK = "text-link underline underline-offset-4";

export type TeamPageProps = { frame: DashboardFrameProps; /** Every team they're on now. Under Sprint, the ones that plan here. */ teams: { id: string; name: string }[]; /** The one that's open. */ team: TeamProgress };
const PAGES = [
  { id: "people", path: "/me/team", title: "People" },
  { id: "others", path: "/me/team/others", title: "Other teams" },
] as const;

const plans = ({ plansHere, noProject }: TeamProgress) => plansHere && !noProject;
/** A page of a team. The address only has the team for someone on more than one. */
export const addressOf = (path: string, id: string, several: boolean) => (several ? `${path}?${new URLSearchParams({ team: id })}` : path);

/** The pages of one team have the same frame: its name, the other page, and who sees this one. */
function TeamFrame({ frame, teams, team, page, who, children }: TeamPageProps & { page: (typeof PAGES)[number]["id"]; who: ReactNode; children: ReactNode }) {
  const several = teams.length > 1;
  const { path } = PAGES.find(({ id }) => id === page)!;
  const connected = team.app !== null || team.help.length > 0;
  return (
    <div>
      <PageTabs label={`Pages of ${team.name}`} pages={PAGES.filter(({ id }) => id !== "others" || connected).map((one) => ({ url: addressOf(one.path, team.id, several), title: one.title }))} current={addressOf(path, team.id, several)} />
      <DashboardFrame {...frame} title={team.name} description={[team.project || team.from?.title, team.cohort].filter(Boolean).join(". ")} who={who}>
        {several && <Choice label="Teams" of={teams.map(({ id, name }) => ({ href: addressOf(path, id, several), text: name, here: id === team.id }))} />}
        {children}
      </DashboardFrame>
    </div>
  );
}

/** For the pages with a part that's also on other teams' page of this sprint. A partner's team isn't there. */
export const othersSee = ({ partner }: { partner: boolean }) => (partner ? "" : " Other teams see the goal, the roles and, in a public repo, the issues of the sprint.");
export const TRACK_SEES = "Your team, and the TAs, instructors and staff of your track.";
const YOU_SEE = (
  <>
    Your team sees your GitHub work and whether your homework is done, never the homework itself.{" "}
    <Link href="/docs/your-team#what-teammates-see-of-your-homework" className={LINK}>What teammates see</Link>
  </>
);

/** What they build, who's on it, and what they earned together. */
export function PeoplePage({ team, teams, frame }: TeamPageProps) {
  // It's what a new team reads first. Later it's there to look back at.
  const from = team.from && <TeamFromCard id={team.id} of="" from={team.from} started={team.project !== ""} />;
  return (
    <TeamFrame frame={frame} teams={teams} team={team} page="people" who={YOU_SEE}>
      <ProjectLinks team={team.name} projectUrl={team.projectUrl} repoUrl={team.repoUrl} />
      {plans(team) ? <p>What you&apos;re doing now, the plan and the standup notes are under <Link href={addressOf("/me/sprint", team.id, teams.length > 1)} className={LINK}>Sprint</Link>.</p>
        : <p>{team.noProject ? "There's no sprint plan here, because this team isn't building a project." : "This team plans its sprints somewhere else, so there's no plan here."}</p>}
      {team.project === "" && from}
      {!plans(team) && <MilestoneCard team={team} of="" />}
      <PeopleCard team={team} of="" besideAnother={plans(team)} />
      <AdvancementCard id={`badges-${team.id}`} title="Team badges" who="Everyone who can open Sprint recap">
        {team.badges.length === 0 ? <p className="text-muted-foreground">{team.noProject || !team.onGitHub ? "None yet. The first one comes when everyone is done with a week's homework." : "None yet. The first one comes when the team finishes a week's milestone, or everyone is done with a week's homework."}</p> : <AllBadges set={TEAM_BADGES[team.track]!} team={team.name} badges={team.badges} streak={team.streak} />}
      </AdvancementCard>
      {team.project !== "" && from}
    </TeamFrame>
  );
}

/** The teams of the same app, with the timeline they share, and the teams it helps. */
export function OthersPage({ timeline, span, ...page }: TeamPageProps & { timeline: SharedTimeline | null; span: Span }) {
  const { team, teams } = page;
  const address = (to: Span) => `/me/team/others?${new URLSearchParams({ ...(teams.length > 1 && { team: team.id }), ...(to === "all" && { show: "all" }) })}`.replace(/\?$/, "");
  return (
    <TeamFrame {...page} page="others" who="Your team. The teams you're connected with see the same about yours.">
      {!team.app && team.help.length === 0 && <p>Your team isn&apos;t connected with another one now.</p>}
      {team.app && <div data-wide="" className={`grid gap-8 ${READING}`}><AppPart id={team.id} app={team.app} timeline={timeline ?? undefined} span={span} address={address} /></div>}
      <HelpPart team={team} of="" />
    </TeamFrame>
  );
}
