import { redirect } from "next/navigation";

import { planSearch, type PlanSearch } from "./search";

export const dynamic = "force-dynamic";

/** The plan is on the team's page now, which decides who may open it. An old link keeps its sprint and week. */
export default async function OldPlanPage({ searchParams }: { searchParams: PlanSearch }) {
  const { sprint, week } = await planSearch(searchParams);
  const query = new URLSearchParams({ ...(sprint !== null && { sprint: String(sprint) }), ...(week !== null && { week: String(week) }) }).toString();
  redirect(`/me/team${query && `?${query}`}`);
}
