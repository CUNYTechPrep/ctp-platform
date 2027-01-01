import type { Metadata } from "next";

import { loadSharedTimelines } from "@/lib/team-plan/load-timeline";

import { openTeam, type TeamSearch } from "../open-team";
import { OthersPage } from "../team-view";

export const metadata: Metadata = { title: "Other teams | Your team | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnOthersPage({ searchParams }: { searchParams: TeamSearch }) {
  const { show } = await searchParams;
  const { page, more } = await openTeam(searchParams, async (db, { userId, now, team }) => (await loadSharedTimelines(db, userId, now)).find(({ teamId }) => teamId === team.id) ?? null);
  return <OthersPage {...page} timeline={more} span={show === "all" ? "all" : "near"} />;
}
