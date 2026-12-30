import type { Metadata } from "next";

import { TeamsTabs } from "@/app/teaching/teams-tabs";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { loadTaughtTeams } from "@/lib/teams/service";

import { openTeaching } from "../open-teaching";
import { TaughtTeamsView } from "./taught-teams-view";

export const metadata: Metadata = { title: "Teams you teach | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** The teams of the tracks an instructor teaches now. */
export default async function TeachingTeamsPage() {
  const pages = await openTeaching("/teaching/teams", (db, manager) => loadTaughtTeams(db, manager, getCodeUse));
  return (
    <>
      <TeamsTabs current="/teaching/teams" />
      <TaughtTeamsView pages={pages} />
    </>
  );
}
