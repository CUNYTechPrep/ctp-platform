import Link from "next/link";
import type { ReactNode } from "react";

import { AdvancementCard, READING } from "@/components/advancement/card";
import { HelpIcon } from "@/components/ctp/help-icon";
import { PageTabs } from "@/components/ctp/page-tabs";
import { ProjectLinks } from "@/components/ctp/project-links";
import { TeamFromCard } from "@/components/pitches/team-from";
import { AllBadges } from "@/components/team-badges/team-badges";
import { BacklogTable } from "@/components/team-plan/issues-card";
import { SharedBacklog } from "@/components/team-plan/shared-backlog";
import { KeepSprint } from "@/components/team-plan/sprint-writer";
import { TakenCard } from "@/components/team-plan/taken-card";
import { Button } from "@/components/ui/button";
import { formUrl } from "@/lib/brainstorm/draft";
import type { SharedPage } from "@/lib/brainstorm/shared";
import type { TeamProgress } from "@/lib/team-badges/service";
import { TEAM_BADGES } from "@/lib/team-badges/sets";
import type { SharedTimeline } from "@/lib/team-plan/load-timeline";
import type { OwnSprint } from "@/lib/team-plan/sprints";
import type { Span } from "@/lib/team-plan/timeline";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { Choice } from "../teams/choice";
import { AppPart } from "./app-part";
import { HelpPart } from "./help-part";
import { MilestoneCard } from "./milestone-card";
import { PeopleCard } from "./people-card";
import { OwnSprintPart, Sprints } from "./plan/plan-view";
import { NoApp, Standups } from "./plan/sprint-of-team";

const LINK = "text-link underline underline-offset-4";

export type TeamPageProps = { frame: DashboardFrameProps; /** Every team they're on now. */ teams: { id: string; name: string }[]; /** The one that's open. */ team: TeamProgress; /** This team has a board on Planning. */ planning?: boolean };
type PageId = "sprint" | "planning" | "backlog" | "standup" | "people" | "others";
const PAGES: { id: PageId; path: string; title: string }[] = [
  { id: "sprint", path: "/me/team", title: "This sprint" },
  { id: "planning", path: "/me/team/planning", title: "Planning" },
  { id: "backlog", path: "/me/team/backlog", title: "Backlog" },
  { id: "standup", path: "/me/team/standup", title: "Standup" },
  { id: "people", path: "/me/team/people", title: "People" },
  { id: "others", path: "/me/team/others", title: "Other teams" },
];

/** It has sprints here. The others plan somewhere else, or have no project. */
const plans = ({ plansHere, noProject }: TeamProgress) => plansHere && !noProject;
/** The pages that a team has something on. */
const pagesOf = (team: TeamProgress, planning: boolean) =>
  PAGES.flatMap((page) => {
    const has: Record<PageId, boolean> = { sprint: true, planning, backlog: plans(team) && team.onGitHub, standup: plans(team), people: plans(team), others: team.app !== null || team.help.length > 0 };
    return has[page.id] ? [page.id === "sprint" && !plans(team) ? { ...page, title: "Your team" } : page] : [];
  });
/** A page of a team. The address only has the team for someone on more than one. */
const addressOf = (path: string, id: string, several: boolean) => (several ? `${path}?${new URLSearchParams({ team: id })}` : path);

/** The pages of one team have the same frame: its name, the other pages, and who sees this one. */
export function TeamFrame({ frame, teams, team, planning = false, page, who, wide, children }: TeamPageProps & Pick<DashboardFrameProps, "wide"> & { page: PageId; who: ReactNode; children: ReactNode }) {
  const several = teams.length > 1;
  const { path } = PAGES.find(({ id }) => id === page)!;
  return (
    <div>
      <PageTabs label={`Pages of ${team.name}`} pages={pagesOf(team, planning).map((one) => ({ url: addressOf(one.path, team.id, several), title: one.title }))} current={addressOf(path, team.id, several)} />
      <DashboardFrame {...frame} title={team.name} description={[!plans(team) && (team.project || team.from?.title), team.cohort].filter(Boolean).join(". ")} who={who} wide={wide}>
        {several && <Choice label="Teams" of={teams.map(({ id, name }) => ({ href: addressOf(path, id, several), text: name, here: id === team.id }))} />}
        {children}
      </DashboardFrame>
    </div>
  );
}

const TRACK_SEES = "Your team, and the TAs, instructors and staff of your track.";
const YOU_SEE = (
  <>
    Your team sees your GitHub work and whether your homework is done, never the homework itself.{" "}
    <Link href="/docs/your-team#what-teammates-see-of-your-homework" className={LINK}>What teammates see</Link>
  </>
);

/** The sprint that's on, or the one they picked: what they build, where it is, and every issue. */
export function SprintPage({ sprint, ...page }: TeamPageProps & { /** Null when it plans somewhere else. */ sprint: OwnSprint | null }) {
  const { team, teams } = page;
  // A finished sprint leaves this week's milestone to the sprint that has it.
  const elsewhere = sprint?.stage === "finished" && team.milestone !== null && !sprint.weeks.includes(team.milestone.week) && sprint.sprints.some((one) => one > sprint.sprint);
  // A sprint that's on has the issues of its weeks already.
  const above = sprint !== null && sprint.stage !== "plan" && sprint.work !== null && team.milestone !== null && sprint.weeks.includes(team.milestone.week);
  // It's what a new team reads first. Later it's there to look back at.
  const from = team.from && <TeamFromCard id={team.id} of="" from={team.from} started={team.project !== ""} />;
  return (
    <TeamFrame {...page} page="sprint" who={sprint ? `${TRACK_SEES} The plan is about the team, and nobody gets a score from it. CTP staff can see in the audit log who changed a role, and who finished a sprint or opened it again.` : YOU_SEE}>
      {team.project === "" && from}
      {sprint ? (
        <OwnSprintPart team={{ ...sprint, project: sprint.project || (team.from?.title ?? "") }} projectUrl={team.projectUrl} repoUrl={team.repoUrl} repoLabels={team.repoLabels} several={teams.length > 1} />
      ) : (
        <>
          <ProjectLinks team={team.name} projectUrl={team.projectUrl} repoUrl={team.repoUrl} />
          <p>{team.noProject ? "There's no sprint plan here, because this team isn't building a project." : "This team plans its sprints somewhere else, so there's no plan here."}</p>
        </>
      )}
      {!above && !elsewhere && <MilestoneCard team={team} of="" />}
      {/* Without a sprint, that would be all there is on this page. */}
      {!plans(team) && <People team={team} />}
      {team.project !== "" && from}
    </TeamFrame>
  );
}

/** What the team may do later, so nobody has to say when. */
export function BacklogPage({ sprint, adds = false, shares = false, ...page }: TeamPageProps & { sprint: OwnSprint; /** They can add an issue here. Otherwise GitHub has the form. */ adds?: boolean; /** Another team has the same repo. */ shares?: boolean }) {
  const { work, open, coming } = sprint;
  const count = work?.backlog.length ?? 0;
  const planned = open.plan && !coming;
  /** No sprint comes after this one. */
  const last = sprint.later.length === 0 && sprint.sprints.at(-1) === sprint.sprint && !coming;
  const several = page.teams.length > 1;
  const add = work && (adds ? <Link href={addressOf("/me/team/backlog/new", page.team.id, several)}>New issue</Link> : <a href={formUrl(work.url, { title: "", text: "", blockedBy: [], type: "type: feature", size: null, place: "backlog" }, page.team.repoLabels ?? [])} target="_blank" rel="noreferrer">New issue<span className="sr-only">, on GitHub in a new tab</span></a>);
  return (
    <TeamFrame {...page} page="backlog" who={shares ? `${TRACK_SEES} Under All teams, the teams that share your repo see which issues you have.` : TRACK_SEES}>
      {shares && <Whose {...page} all={false} />}
      <TakenCard taken={sprint.taken} own />
      {!work ? <NoApp team={sprint} /> : (
        <AdvancementCard id="backlog" title="Backlog" help={<HelpIcon about="the Backlog" />} action={<Button asChild>{add}</Button>}>
          {count === 0 ? <p className="text-muted-foreground">It&apos;s empty. Press New issue to add the first one. A feature, bug, chore or docs from GitHub without a week&apos;s milestone shows up here too.</p> : (
            <>
              <p>{count === 1 ? "1 issue" : `${count} issues`}{!planned && last ? ". The last sprint is over, so there's no next one to plan." : <>, {planned ? <>for this sprint or a later one. <Link href={addressOf("/me/team/plan", page.team.id, several)} className={LINK}>Pick the work</Link> on the plan.</> : "for when you plan the next sprint."}</>} What&apos;s left from an earlier sprint is on top.</p>
              <BacklogTable work={work} />
            </>
          )}
          <p className="text-sm text-muted-foreground">Change an issue on GitHub, and it changes here. <a href={`${work.url}/issues`} target="_blank" rel="noreferrer" className={LINK}>See all issues on GitHub<span className="sr-only">, in a new tab</span></a></p>
        </AdvancementCard>
      )}
    </TeamFrame>
  );
}

/** The Backlog is the team's own, or has every issue of the repo that teams share. */
const Whose = ({ team, teams, all }: Pick<TeamPageProps, "team" | "teams"> & { all: boolean }) => {
  const kept: Record<string, string> = teams.length > 1 ? { team: team.id } : {};
  const at = (more: Record<string, string>) => `/me/team/backlog?${new URLSearchParams({ ...more, ...kept })}`.replace(/\?$/, "");
  return <Choice label="Whose issues" of={[{ href: at({}), text: "Your team", here: !all }, { href: at({ show: "all" }), text: "All teams", here: all }]} />;
};
/** Every open issue of the repo, by team. */
export const SharedBacklogPage = ({ shared, takes, ...page }: TeamPageProps & { shared: SharedPage; takes: boolean }) => (
  <TeamFrame {...page} page="backlog" who="The people on the teams that share this repo. They see which issues you have, too. The repo is public, so anyone can read that on GitHub.">
    <Whose {...page} all />
    <SharedBacklog key={shared.teamId} page={shared} takes={takes} />
  </TeamFrame>
);

/** The notes of each class, and the boxes to write them in. */
export function StandupPage({ sprint, ...page }: TeamPageProps & { sprint: OwnSprint }) {
  const several = page.teams.length > 1;
  return (
    <TeamFrame {...page} page="standup" who={`${TRACK_SEES} Nobody gets a score from it.`}>
      <KeepSprint sprint={sprint.sprint} />
      <Sprints base="/me/team/standup" team={sprint} kept={several ? { team: sprint.id } : {}} />
      <Standups key={`${sprint.id} ${sprint.sprint}`} team={sprint} own={{ standup: sprint.standup, several }} />
    </TeamFrame>
  );
}

/** Who's on the team, and what they earned together. */
const People = ({ team }: { team: TeamProgress }) => (
  <>
    <PeopleCard team={team} of="" besideAnother={plans(team)} />
    <AdvancementCard id={`badges-${team.id}`} title="Team badges" who="Everyone who can open Sprint recap">
      {team.badges.length === 0 ? <p className="text-muted-foreground">{team.noProject || !team.onGitHub ? "None yet. The first one comes when everyone is done with a week's homework." : "None yet. The first one comes when the team finishes a week's milestone, or everyone is done with a week's homework."}</p> : <AllBadges set={TEAM_BADGES[team.track]!} team={team.name} badges={team.badges} streak={team.streak} />}
    </AdvancementCard>
  </>
);

/** A page for it, next to a team's sprint. */
export const PeoplePage = (page: TeamPageProps) => <TeamFrame {...page} page="people" who={YOU_SEE}><People team={page.team} /></TeamFrame>;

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
