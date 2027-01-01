import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { openTeam, sprintOf, type TeamSearch } from "../open-team";
import { BacklogPage } from "../team-view";

export const metadata: Metadata = { title: "Backlog | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnBacklogPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page, more } = await openTeam(searchParams, sprintOf);
  // The team plans somewhere else, or has no project.
  if (!more) redirect(`/me/team?${new URLSearchParams({ team: page.team.id })}`);
  return <BacklogPage {...page} sprint={more} />;
}
