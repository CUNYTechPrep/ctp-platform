import type { Metadata } from "next";

import type { TeamSearch } from "../open-team";
import { openPlanning } from "./open-planning";
import { GoalPage } from "./planning-steps";

export const metadata: Metadata = { title: "Planning | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanningGoalPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page } = await openPlanning("", searchParams, async () => null);
  return <GoalPage {...page} />;
}
