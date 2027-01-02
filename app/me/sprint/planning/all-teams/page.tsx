import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { takesFromTeams } from "@/lib/brainstorm/publish";
import { canAddIssue } from "@/lib/brainstorm/service";
import { loadShared } from "@/lib/brainstorm/shared-service";
import { getPublisher } from "@/lib/github/write";

import type { TeamSearch } from "../../../team/open-team";
import { openPlanning } from "../open-planning";
import { SharedIssuesPage } from "../planning-steps";

export const metadata: Metadata = { title: "Shared issues | Sprint | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PlanningAllTeamsPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page, loaded } = await openPlanning(searchParams, async (db, about) => {
    const { userId, now, team } = about;
    const takes = (team.repoLabels?.length ?? 0) > 0 && (await getPublisher()) !== null && (await canAddIssue(db, about, team.id, now));
    return { shared: await loadShared(db, userId, team.id, now, takes && (await takesFromTeams(db, about))), takes };
  });
  // No other team has this repo now.
  if (!loaded.shared) redirect(`/me/sprint/planning?${new URLSearchParams({ team: page.team.id })}`);
  return <SharedIssuesPage {...page} shared={loaded.shared} takes={loaded.takes} />;
}
