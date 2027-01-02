import type { ReactNode } from "react";

import { PageTabs } from "@/components/ctp/page-tabs";
import { KeepSprint } from "@/components/team-plan/sprint-writer";
import type { OwnSprint } from "@/lib/team-plan/sprints";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { MilestoneCard } from "../team/milestone-card";
import { addressOf, TRACK_SEES, type TeamPageProps } from "../team/team-view";
import { Choice } from "../teams/choice";
import { OwnSprintPart, Sprints } from "./plan-view";
import { Standups } from "./sprint-of-team";

const PAGES = [
  { id: "sprint", path: "/me/sprint", title: "This sprint" },
  { id: "planning", path: "/me/sprint/planning", title: "Planning" },
  { id: "standup", path: "/me/sprint/standup", title: "Standup" },
] as const;

export type SprintPageProps = TeamPageProps & { /** Of the team that's open. */ sprint: OwnSprint };

/** The pages under Sprint have the same frame: the other pages, whose sprint it is, and who sees this one. */
export function SprintFrame({ frame, teams, team, page, at, who, wide, children }: TeamPageProps & Pick<DashboardFrameProps, "wide"> & { page: (typeof PAGES)[number]["id"]; /** Where it is, when it's a part of that page. */ at?: string; who: ReactNode; children: ReactNode }) {
  const several = teams.length > 1;
  const { path } = PAGES.find(({ id }) => id === page)!;
  return (
    <div>
      <PageTabs label="Pages of the sprint" pages={PAGES.map((one) => ({ url: addressOf(one.path, team.id, several), title: one.title }))} current={addressOf(path, team.id, several)} />
      <DashboardFrame {...frame} title="Sprint" description={[team.name, team.cohort].filter(Boolean).join(". ")} who={who} wide={wide}>
        {several && <Choice label="Teams" of={teams.map(({ id, name }) => ({ href: addressOf(at ?? path, id, several), text: name, here: id === team.id }))} />}
        {children}
      </DashboardFrame>
    </div>
  );
}

/** The sprint that's on, or the one they picked: what they build, where it is, and every issue. */
export function SprintPage({ sprint, ...page }: SprintPageProps) {
  const { team, teams } = page;
  // A finished sprint leaves this week's milestone to the sprint that has it.
  const elsewhere = sprint.stage === "finished" && team.milestone !== null && !sprint.weeks.includes(team.milestone.week) && sprint.sprints.some((one) => one > sprint.sprint);
  // A sprint that's on has the issues of its weeks already.
  const above = sprint.stage !== "plan" && sprint.work !== null && team.milestone !== null && sprint.weeks.includes(team.milestone.week);
  return (
    <SprintFrame {...page} page="sprint" who={`${TRACK_SEES} The plan is about the team, and nobody gets a score from it. CTP staff can see in the audit log who changed a role, and who finished a sprint or opened it again.`}>
      <OwnSprintPart team={{ ...sprint, project: sprint.project || (team.from?.title ?? "") }} projectUrl={team.projectUrl} repoUrl={team.repoUrl} repoLabels={team.repoLabels} several={teams.length > 1} />
      {!above && !elsewhere && <MilestoneCard team={team} of="" />}
    </SprintFrame>
  );
}

/** The notes of each class, and the boxes to write them in. */
export function StandupPage({ sprint, ...page }: SprintPageProps) {
  const several = page.teams.length > 1;
  return (
    <SprintFrame {...page} page="standup" who={`${TRACK_SEES} Nobody gets a score from it.`}>
      <KeepSprint sprint={sprint.sprint} />
      <Sprints base="/me/sprint/standup" team={sprint} kept={several ? { team: sprint.id } : {}} />
      <Standups key={`${sprint.id} ${sprint.sprint}`} team={sprint} own={{ standup: sprint.standup, several }} />
    </SprintFrame>
  );
}
