import { redirect } from "next/navigation";

import { loadOwnSprints } from "@/lib/team-plan/sprints";

import { openPage } from "../../open-page";
import { planSearch, type PlanSearch } from "./search";

export type PlanAsked = PlanSearch & Promise<{ team?: string | string[] }>;

/** Opens a page about one sprint, for someone on the team. Without a team in the address it's their first one that plans here. */
export async function openPlan(searchParams: PlanAsked) {
  const asked = await planSearch(searchParams);
  const { team: wanted } = await searchParams;
  const { data: sprints, frame } = await openPage("/me/team", (db, { userId, now }) => loadOwnSprints(db, userId, { ...asked, week: null }, now));
  const team = sprints.find(({ id }) => id === wanted) ?? sprints[0];
  // Their team plans somewhere else, or has no project.
  if (!team) redirect("/me/team");
  return { frame, team, teams: sprints.map(({ id, name }) => ({ id, name })) };
}
