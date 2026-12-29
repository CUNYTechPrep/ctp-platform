import type { Metadata } from "next";

import { loadOwnTeams } from "@/lib/team-badges/service";

import { openPage } from "../open-page";
import { TeamView } from "./team-view";

export const metadata: Metadata = { title: "Your team | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnTeamPage() {
  const { data, frame } = await openPage("/me/team", (db, { seenBy, now }) => loadOwnTeams(db, seenBy, now));
  return <TeamView frame={frame} teams={data} />;
}
