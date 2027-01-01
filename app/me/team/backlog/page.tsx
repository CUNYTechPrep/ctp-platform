import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { canAddIssue } from "@/lib/brainstorm/service";
import { getPublisher } from "@/lib/github/write";

import { openTeam, sprintOf, type TeamSearch } from "../open-team";
import { BacklogPage } from "../team-view";

export const metadata: Metadata = { title: "Backlog | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnBacklogPage({ searchParams }: { searchParams: TeamSearch }) {
  // Without the app's key nothing can be written, so the button opens GitHub.
  const { page, more } = await openTeam(searchParams, async (db, about) => {
    const [sprint, adds] = await Promise.all([sprintOf(db, about), getPublisher().then((publisher) => publisher !== null && canAddIssue(db, about, about.team.id, about.now))]);
    return sprint && { sprint, adds };
  });
  // The team plans somewhere else, or has no project.
  if (!more) redirect(`/me/team?${new URLSearchParams({ team: page.team.id })}`);
  return <BacklogPage {...page} {...more} />;
}
