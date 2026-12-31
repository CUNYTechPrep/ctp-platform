import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { takesFromTeams } from "@/lib/brainstorm/publish";
import { canAddIssue } from "@/lib/brainstorm/service";
import { loadShared, sharesRepo } from "@/lib/brainstorm/shared-service";
import { getPublisher } from "@/lib/github/write";

import { openTeam, sprintOf, type TeamSearch } from "../open-team";
import { BacklogPage, SharedBacklogPage } from "../team-view";

export const metadata: Metadata = { title: "Backlog | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnBacklogPage({ searchParams }: { searchParams: TeamSearch }) {
  const all = (await searchParams).show === "all";
  // Without the app's key nothing can be written, so the button opens GitHub.
  const { page, more } = await openTeam(searchParams, async (db, about) => {
    const { team, now } = about;
    const adds = (await getPublisher()) !== null && (await canAddIssue(db, about, team.id, now));
    const takes = (team.repoLabels?.length ?? 0) > 0 && adds;
    const shared = all ? await loadShared(db, about.userId, team.id, now, takes && (await takesFromTeams(db, about))) : null;
    if (shared) return { is: "all" as const, shared, takes };
    const sprint = await sprintOf(db, about);
    return sprint && { is: "own" as const, sprint, adds, shares: await sharesRepo(db, team.repoUrl, now) };
  });
  // The team plans somewhere else, or has no project, or nothing of it is on GitHub.
  if (!more || (more.is === "own" && !more.sprint.work)) redirect(`/me/team?${new URLSearchParams({ team: page.team.id })}`);
  if (more.is === "all") return <SharedBacklogPage {...page} shared={more.shared} takes={more.takes} />;
  return <BacklogPage {...page} sprint={more.sprint} adds={more.adds} shares={more.shares} />;
}
