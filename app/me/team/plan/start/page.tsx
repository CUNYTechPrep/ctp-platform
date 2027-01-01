import type { Metadata } from "next";

import { openPlan, type PlanAsked } from "../open-plan";
import { StartPage } from "../plan-steps";

export const metadata: Metadata = { title: "Start the sprint | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanStartPage({ searchParams }: { searchParams: PlanAsked }) {
  const { pick, ...plan } = await openPlan(searchParams, { withWork: true });
  return <StartPage {...plan} unsent={pick?.cards.filter(({ changed }) => changed).length} />;
}
