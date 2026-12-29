import type { Metadata } from "next";

import { loadOwnPlans } from "@/lib/team-plan/service";

import { openPage } from "../../open-page";
import { OwnPlanView } from "./plan-view";
import { planSearch, type PlanSearch } from "./search";

export const metadata: Metadata = { title: "Team plan | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TeamPlanPage({ searchParams }: { searchParams: PlanSearch }) {
  const { tab, week } = await planSearch(searchParams);
  const { data, frame } = await openPage("/me/team", (db, { userId, now }) => loadOwnPlans(db, userId, week, now));
  return <OwnPlanView frame={frame} tab={tab} teams={data} />;
}
