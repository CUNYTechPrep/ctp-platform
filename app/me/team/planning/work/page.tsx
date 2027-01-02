import type { Metadata } from "next";
import { redirect } from "next/navigation";

import type { TeamSearch } from "../../open-team";
import { loadWork } from "../load-work";
import { openPlanning } from "../open-planning";
import { WorkPage } from "../planning-steps";

export const metadata: Metadata = { title: "Work of the sprint | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanningWorkPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page, loaded } = await openPlanning("/work", searchParams, loadWork);
  // Nothing of a partner's repo is here.
  if (page.sprint.partner) redirect(`/me/team/planning?${new URLSearchParams({ sprint: String(page.sprint.sprint), team: page.team.id })}`);
  return <WorkPage {...page} work={loaded} />;
}
