import { FinishPage } from "../app/me/team/finish/finish-view";
import { BacklogPage, SprintPage, StandupPage, type TeamPageProps } from "../app/me/team/team-view";
import type { TeamProgress } from "@/lib/team-badges/service";
import type { OwnSprint } from "@/lib/team-plan/sprints";

/** A team that has nothing yet besides its sprint. */
export const teamOf = ({ id, name, cohort, project, work }: OwnSprint): TeamProgress => ({ id, name, cohort, project, noProject: false, plansHere: true, onGitHub: work !== null, projectUrl: null, repoUrl: null, track: "WEB_DEV", week: null, people: [], badges: [], streak: 0, milestone: null, app: null, help: [] });

const PAGES = { sprint: SprintPage, standup: StandupPage, backlog: BacklogPage };
/** The pages of a team that are about its sprint, for the stories of the plan and of the standup notes. The first team is the one that's open. */
export function OwnPlanView({ frame, teams, more, on = "sprint", adds, shares }: Pick<TeamPageProps, "frame"> & { teams: OwnSprint[]; /** What the team has besides the plan. */ more?: Partial<TeamProgress>; on?: keyof typeof PAGES | "finish"; /** They can add an issue here. */ adds?: boolean; /** Another team has the same repo. */ shares?: boolean }) {
  if (on === "finish") return <FinishPage frame={frame} team={teams[0]!} teams={teams.map(({ id, name }) => ({ id, name }))} />;
  const Page = PAGES[on];
  const only = on === "backlog" ? { adds, shares } : {};
  return <Page {...only} frame={frame} teams={teams.map(({ id, name }) => ({ id, name }))} team={{ ...teamOf(teams[0]!), ...more }} sprint={teams[0]!} />;
}
