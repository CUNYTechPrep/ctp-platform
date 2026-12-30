import type { ComponentProps } from "react";

import { TeamView } from "../app/me/team/team-view";
import type { TeamProgress } from "@/lib/team-badges/service";
import type { OwnSprint } from "@/lib/team-plan/sprints";

/** What's under the sprint, for a team that has nothing there yet. */
const teamOf = ({ id, name, cohort, project }: OwnSprint): TeamProgress => ({ id, name, cohort, project, noProject: false, plansHere: true, projectUrl: null, repoUrl: null, track: "WEB_DEV", week: null, people: [], badges: [], streak: 0, milestone: null, shared: null, linked: [] });

/** The page of a team that's about its sprint, for the stories of the plan and of the standup notes. */
export const OwnPlanView = ({ teams, more, ...page }: Omit<ComponentProps<typeof TeamView>, "teams" | "sprints"> & { teams: OwnSprint[]; /** What the team has besides the plan. */ more?: Partial<TeamProgress> }) => <TeamView {...page} teams={teams.map((team) => ({ ...teamOf(team), ...more }))} sprints={teams} />;
