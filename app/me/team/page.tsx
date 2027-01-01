import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { openTeam, sprintOf, type TeamSearch } from "./open-team";
import { SprintPage } from "./team-view";

export const metadata: Metadata = { title: "Your team | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnTeamPage({ searchParams }: { searchParams: TeamSearch }) {
  const { week, timeline, show, team } = await searchParams;
  const kept: Record<string, string> = typeof team === "string" ? { team } : {};
  // The notes of a week and the timeline were on this page, and there are links to them.
  if (typeof week === "string" && /^\d{1,2}$/.test(week)) redirect(`/me/team/standup?${new URLSearchParams({ ...kept, week })}`);
  if (timeline === "open") redirect(`/me/team/others?${new URLSearchParams({ ...kept, ...(show === "all" && { show }) })}`);
  const { page, more } = await openTeam(searchParams, sprintOf);
  return <SprintPage {...page} sprint={more} />;
}
