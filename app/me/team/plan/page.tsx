import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { openPlan, type PlanAsked } from "./open-plan";
import { GoalPage } from "./plan-steps";
import { planSearch } from "./search";

export const metadata: Metadata = { title: "Plan the sprint | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanPage({ searchParams }: { searchParams: PlanAsked }) {
  // An old link to the standup notes of a week.
  const { week } = await planSearch(searchParams);
  const { team } = await searchParams;
  if (week !== null) redirect(`/me/team/standup?${new URLSearchParams({ week: String(week), ...(typeof team === "string" && { team }) })}`);
  return <GoalPage {...await openPlan(searchParams, { withWork: true })} />;
}
