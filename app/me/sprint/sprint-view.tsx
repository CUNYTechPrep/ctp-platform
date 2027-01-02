import type { ReactNode } from "react";

import { PageTabs } from "@/components/ctp/page-tabs";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { KeepSprint } from "@/components/team-plan/sprint-writer";
import { sprintAddress, sprintPage, sprintTabs, type SprintPageId } from "@/lib/team-plan/pages";
import type { OwnSprint } from "@/lib/team-plan/sprints";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { MilestoneCard } from "../team/milestone-card";
import { othersSee, TRACK_SEES, type TeamPageProps } from "../team/team-view";
import { Choice } from "../teams/choice";
import { OwnSprintPart, Sprints } from "./plan-view";
import { Standups } from "./sprint-of-team";

export type SprintPageProps = TeamPageProps & { /** Of the team that's open. */ sprint: OwnSprint; /** Another team has the same repo, so there's a page with the issues of all of them. */ shares?: boolean };

/** The pages under Sprint have the same frame: which sprint, the pages for it, and who sees this one. Who sees it is under the row, so the row stays where it is from page to page. */
export function SprintFrame({ frame, teams, team, sprint, shares = false, page, who, wide, children }: SprintPageProps & Pick<DashboardFrameProps, "wide"> & { page: Exclude<SprintPageId, "teams">; who: ReactNode; children: ReactNode }) {
  const several = teams.length > 1;
  const at = { sprint: sprint.sprint, team: several ? team.id : null };
  return (
    <DashboardFrame {...frame} title="Sprint" description={[team.name, team.cohort].filter(Boolean).join(". ")} who={null} wide={wide}>
      <div className="grid gap-4">
        {several && <Choice label="Teams" of={teams.map(({ id, name }) => ({ href: sprintAddress(page, { ...at, team: id }), text: name, here: id === team.id }))} />}
        {page === "shared" ? <p>This is every open issue of the repo, whatever sprint it&apos;s in.</p> : <Sprints base={sprintPage(page).path} team={sprint} kept={several ? { team: team.id } : {}} />}
        <PageTabs inPage label="Pages of the sprint" {...sprintTabs({ here: page, ...at, shares })} />
      </div>
      <WhoSeesIt quiet open>{who}</WhoSeesIt>
      {children}
    </DashboardFrame>
  );
}

/** The sprint that's on, or the one they picked: what they build, where it is, and every issue. */
export function SprintPage(page: SprintPageProps) {
  const { sprint, team, teams } = page;
  // A finished sprint leaves this week's milestone to the sprint that has it.
  const elsewhere = sprint.stage === "finished" && team.milestone !== null && !sprint.weeks.includes(team.milestone.week) && sprint.sprints.some((one) => one > sprint.sprint);
  // A sprint that's on has the issues of its weeks already.
  const above = sprint.stage !== "plan" && sprint.work !== null && team.milestone !== null && sprint.weeks.includes(team.milestone.week);
  return (
    <SprintFrame {...page} page="sprint" who={`${TRACK_SEES}${othersSee(sprint)} The plan is about the team, and nobody gets a score from it. CTP staff can see in the audit log who changed a role, and who finished a sprint or opened it again.`}>
      <OwnSprintPart team={{ ...sprint, project: sprint.project || (team.from?.title ?? "") }} projectUrl={team.projectUrl} repoUrl={team.repoUrl} repoLabels={team.repoLabels} several={teams.length > 1} />
      {!above && !elsewhere && <MilestoneCard team={team} of="" />}
    </SprintFrame>
  );
}

/** The notes of each class, and the boxes to write them in. */
export function StandupPage(page: SprintPageProps) {
  const { sprint } = page;
  const several = page.teams.length > 1;
  return (
    <SprintFrame {...page} page="standup" who={`${TRACK_SEES} Other teams don't see these. Nobody gets a score from it.`}>
      <KeepSprint sprint={sprint.sprint} />
      <Standups key={`${sprint.id} ${sprint.sprint}`} team={sprint} own={{ standup: sprint.standup, several }} />
    </SprintFrame>
  );
}
