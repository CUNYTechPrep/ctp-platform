import type { Metadata } from "next";

import { canBrainstorm } from "@/lib/brainstorm/service";
import { loadOwnTeams } from "@/lib/team-badges/service";
import { loadOwnSprints } from "@/lib/team-plan/sprints";

import { openPage } from "../open-page";
import { planSearch, type PlanSearch } from "./plan/search";
import { TeamView } from "./team-view";

export const metadata: Metadata = { title: "Your team | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnTeamPage({ searchParams }: { searchParams: PlanSearch }) {
  const asked = await planSearch(searchParams);
  const { data, frame } = await openPage("/me/team", async (db, { seenBy, userId, reader, now }) => ({
    teams: await loadOwnTeams(db, seenBy, now),
    sprints: await loadOwnSprints(db, userId, asked, now),
    brainstorm: await canBrainstorm(db, { userId, roles: reader.roles }, now),
  }));
  return <TeamView frame={frame} {...data} />;
}
