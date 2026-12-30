import type { Metadata } from "next";

import { loadTeamStandups } from "@/lib/standup/service";

import { openPage } from "../../open-page";
import { StandupView } from "./standup-view";

export const metadata: Metadata = { title: "Standup | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** One week for every team, from `week`, or the one that was on the page for each team, from `on`. */
function weeksAsked({ week, on }: Record<string, string | string[] | undefined>): number | Map<string, number> | null {
  if (typeof week === "string" && /^\d{1,2}$/.test(week)) return Number(week);
  const each = [on ?? []].flat().flatMap((one) => {
    const [, team, number] = /^([\w-]{1,64})\.(\d{1,2})$/.exec(one) ?? [];
    return team ? [[team, Number(number)] as const] : [];
  });
  return each.length > 0 ? new Map(each) : null;
}

export default async function StandupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const asked = weeksAsked(await searchParams);
  const { data, frame } = await openPage("/me/team", (db, { userId, now }) => loadTeamStandups(db, userId, asked, now));
  return <StandupView frame={frame} teams={data} />;
}
