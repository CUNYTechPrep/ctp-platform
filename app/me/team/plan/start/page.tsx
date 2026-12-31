import type { Metadata } from "next";

import { openPlan, type PlanAsked } from "../open-plan";
import { StartPage } from "../plan-steps";

export const metadata: Metadata = { title: "Start the sprint | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanStartPage({ searchParams }: { searchParams: PlanAsked }) {
  const { frame, team, teams } = await openPlan(searchParams);
  return <StartPage frame={frame} team={team} teams={teams} />;
}
