import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getRouter } from "@/lib/ai/classroom-router";
import { canBrainstorm, loadBrainstorm } from "@/lib/brainstorm/service";
import { getPublisher } from "@/lib/github/write";

import { openTeam, type TeamSearch } from "../open-team";
import { PlanningPage } from "./planning-view";

export const metadata: Metadata = { title: "Planning | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** For fellows on a team whose staff turned it on, while it isn't switched off for everyone. */
export default async function OwnPlanningPage({ searchParams }: { searchParams: TeamSearch }) {
  const { page, more } = await openTeam(searchParams, async (db, about) => {
    if (!(await canBrainstorm(db, about, about.now))) return null;
    return loadBrainstorm(db, about.userId, { team: about.team.id, sprint: about.asked.sprint }, (await getRouter()) !== null, about.now);
  });
  if (!more?.here) redirect(`/me/team?${new URLSearchParams({ team: page.team.id })}`);
  // Without a team in the address, it's the first one that has a board.
  if (more.here !== page.team.id) redirect(typeof (await searchParams).team === "string" ? `/me/team?${new URLSearchParams({ team: page.team.id })}` : `/me/team/planning?${new URLSearchParams({ team: more.here })}`);
  return <PlanningPage {...page} board={more.page} canPublish={(await getPublisher()) !== null} />;
}
