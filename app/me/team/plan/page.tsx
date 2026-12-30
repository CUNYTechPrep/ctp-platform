import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { loadOwnPlans } from "@/lib/team-plan/service";
import { loadOwnSprints } from "@/lib/team-plan/sprints";

import { openPage } from "../../open-page";
import { OwnPlanView, OwnSprintView } from "./plan-view";
import { planSearch, type PlanSearch } from "./search";

export const metadata: Metadata = { title: "Team plan | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TeamPlanPage({ searchParams }: { searchParams: PlanSearch }) {
  const { tab, week, sprint } = await planSearch(searchParams);
  if (tab === "sprint") {
    const { data, frame } = await openPage("/me/team", (db, { userId, now }) => loadOwnSprints(db, userId, sprint, now));
    if (data.length === 0) notFound();
    return <OwnSprintView frame={frame} teams={data} />;
  }
  const { data, frame } = await openPage("/me/team", (db, { userId, now }) => loadOwnPlans(db, userId, week, now));
  // Only a team without a project.
  if (data.length === 0) notFound();
  return <OwnPlanView frame={frame} tab={tab} teams={data} />;
}
