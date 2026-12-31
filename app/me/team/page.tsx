import type { Metadata } from "next";

import { canBrainstorm } from "@/lib/brainstorm/service";
import { loadOwnTeams } from "@/lib/team-badges/service";
import { loadSharedTimelines } from "@/lib/team-plan/load-timeline";
import { loadOwnSprints } from "@/lib/team-plan/sprints";
import type { Span } from "@/lib/team-plan/timeline";

import { openPage } from "../open-page";
import { planSearch, type PlanSearch } from "./plan/search";
import { TeamView } from "./team-view";

export const metadata: Metadata = { title: "Your team | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnTeamPage({ searchParams }: { searchParams: PlanSearch & Promise<{ timeline?: string | string[]; show?: string | string[] }> }) {
  const asked = await planSearch(searchParams);
  const { timeline, show } = await searchParams;
  /** The sprint on the page stays when the timeline changes. */
  const address = (span: Span) => `/me/team?${new URLSearchParams({ ...(asked.sprint !== null && { sprint: String(asked.sprint) }), ...(asked.week !== null && { week: String(asked.week) }), timeline: "open", ...(span === "all" && { show: "all" }) })}`;
  const { data, frame } = await openPage("/me/team", async (db, { seenBy, userId, reader, now }) => ({
    teams: await loadOwnTeams(db, seenBy, now),
    sprints: await loadOwnSprints(db, userId, asked, now),
    timelines: await loadSharedTimelines(db, userId, now),
    brainstorm: await canBrainstorm(db, { userId, roles: reader.roles }, now),
  }));
  return <TeamView frame={frame} {...data} timeline={{ open: timeline === "open", span: show === "all" ? "all" : "near", address }} />;
}
