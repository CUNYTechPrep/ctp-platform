import type { Metadata } from "next";

import { openPlan, type PlanAsked } from "../plan/open-plan";
import { FinishPage } from "./finish-view";

export const metadata: Metadata = { title: "Finish the sprint | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnFinishPage({ searchParams }: { searchParams: PlanAsked }) {
  const { frame, team, teams } = await openPlan(searchParams);
  return <FinishPage frame={frame} team={team} teams={teams} />;
}
