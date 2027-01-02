import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { openTeam, type TeamSearch } from "./open-team";
import { PeoplePage } from "./team-view";

export const metadata: Metadata = { title: "Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnTeamPage({ searchParams }: { searchParams: TeamSearch }) {
  const { week, sprint, timeline, show, team } = await searchParams;
  const kept: Record<string, string> = typeof team === "string" ? { team } : {};
  // A sprint, the notes of a week and the timeline were on this page, and there are links to them.
  const number = (value: string | string[] | undefined) => (typeof value === "string" && /^\d{1,2}$/.test(value) ? value : null);
  if (number(week)) redirect(`/me/sprint/standup?${new URLSearchParams({ ...(number(sprint) && { sprint: number(sprint)! }), week: number(week)!, ...kept })}`);
  if (number(sprint)) redirect(`/me/sprint?${new URLSearchParams({ sprint: number(sprint)!, ...kept })}`);
  if (timeline === "open") redirect(`/me/team/others?${new URLSearchParams({ ...kept, ...(show === "all" && { show }) })}`);
  const { page } = await openTeam(searchParams, async () => null);
  return <PeoplePage {...page} />;
}
