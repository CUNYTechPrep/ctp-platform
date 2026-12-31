import type { Metadata } from "next";

import { openPlan, type PlanAsked } from "../open-plan";
import { RolesPage } from "../plan-steps";

export const metadata: Metadata = { title: "Roles of the sprint | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanRolesPage({ searchParams }: { searchParams: PlanAsked }) {
  const { frame, team, teams } = await openPlan(searchParams);
  return <RolesPage frame={frame} team={team} teams={teams} />;
}
