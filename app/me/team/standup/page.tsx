import type { Metadata } from "next";

import { loadTeamStandups } from "@/lib/standup/service";

import { openPage } from "../../open-page";
import { StandupView } from "./standup-view";

export const metadata: Metadata = { title: "Standup | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function StandupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { week } = await searchParams;
  const { data, frame } = await openPage("/me/team", (db, { userId, now }) => loadTeamStandups(db, userId, typeof week === "string" && /^\d{1,2}$/.test(week) ? Number(week) : null, now));
  return <StandupView frame={frame} teams={data} />;
}
