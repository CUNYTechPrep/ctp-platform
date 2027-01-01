import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { openTeam, type TeamSearch } from "../open-team";
import { PeoplePage } from "../team-view";

export const metadata: Metadata = { title: "People | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnPeoplePage({ searchParams }: { searchParams: TeamSearch }) {
  const { page } = await openTeam(searchParams, async () => null);
  // Without sprints here, it's all on one page.
  if (!page.team.plansHere || page.team.noProject) redirect(page.teams.length > 1 ? `/me/team?${new URLSearchParams({ team: page.team.id })}` : "/me/team");
  return <PeoplePage {...page} />;
}
