import type { Metadata } from "next";

import type { TeamSearch } from "../../open-team";
import { loadWork, unsentIn } from "../load-work";
import { openPlanning } from "../open-planning";
import { StartPage } from "../planning-steps";

export const metadata: Metadata = { title: "Start the sprint | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanningStartPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page, loaded } = await openPlanning("/start", searchParams, loadWork);
  return <StartPage {...page} unsent={unsentIn(loaded)} />;
}
