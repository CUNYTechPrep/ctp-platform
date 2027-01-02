// The pages under Sprint: one row of them, for the sprint that's picked above it.

import type { NavLink } from "../nav/links";

/** In the order of the row. */
export const SPRINT_PAGES = [
  { id: "sprint", path: "/me/sprint", title: "Overview" },
  { id: "work", path: "/me/sprint/planning", title: "Planning" },
  { id: "roles", path: "/me/sprint/planning/roles", title: "Roles" },
  { id: "start", path: "/me/sprint/planning/start", title: "Start sprint" },
  { id: "standup", path: "/me/sprint/standup", title: "Standup" },
  { id: "shared", path: "/me/sprint/planning/all-teams", title: "Shared issues" },
  { id: "teams", path: "/me/sprint/teams", title: "Every team" },
] as const;
export type SprintPageId = (typeof SPRINT_PAGES)[number]["id"];
export const sprintPage = (id: SprintPageId) => SPRINT_PAGES.find((page) => page.id === id)!;

/** `now` is the sprint that's on, and `plan` the one that the team can plan now. In the last class of a sprint that's the next one. Null when there's none. */
export type Opens = Record<"now" | "plan", number | null>;

/** An address under Sprint. The team is only in it for someone who plans with more than one. */
export function sprintAddress(id: SprintPageId, { sprint, team }: { sprint: number | null; team: string | null }): string {
  const query = new URLSearchParams({ ...(sprint !== null && { sprint: String(sprint) }), ...(team !== null && { team }) });
  return query.size > 0 ? `${sprintPage(id).path}?${query}` : sprintPage(id).path;
}

/** The row, for someone on a team that plans here. Each page opens the same sprint. `shares`: another team has the same repo. */
export function sprintTabs({ here, shares, ...of }: { here: SprintPageId; sprint: number | null; team: string | null; shares: boolean }): { pages: NavLink[]; current: string } {
  return { pages: SPRINT_PAGES.filter(({ id }) => id !== "shared" || shares).map(({ id, title }) => ({ url: sprintAddress(id, of), title })), current: sprintAddress(here, of) };
}
