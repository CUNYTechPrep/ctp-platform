import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { loadOwnSprints } from "@/lib/team-plan/sprints";

import { openPage } from "../../open-page";
import { OwnPlanView } from "./plan-view";
import { planSearch, type PlanSearch } from "./search";

export const metadata: Metadata = { title: "Team plan | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TeamPlanPage({ searchParams }: { searchParams: PlanSearch }) {
  const asked = await planSearch(searchParams);
  const { data, frame } = await openPage("/me/team", (db, { userId, now }) => loadOwnSprints(db, userId, asked, now));
  // Every team they're on has its own ways, and plans somewhere else, or has no project.
  if (data.length === 0) notFound();
  return <OwnPlanView frame={frame} teams={data} />;
}
