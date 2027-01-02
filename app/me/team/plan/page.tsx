import { redirect } from "next/navigation";

import { planned } from "./old-address";

export const dynamic = "force-dynamic";

type Search = Promise<{ team?: string | string[]; sprint?: string | string[]; week?: string | string[] }>;
/** A sprint is planned on the team's Planning tab now. That page decides who may open it. */
export default async function OldPlanPage({ searchParams }: { searchParams: Search }) {
  const { week, team } = await searchParams;
  // An even older link, to the standup notes of a week.
  if (typeof week === "string" && /^\d{1,2}$/.test(week)) redirect(`/me/team/standup?${new URLSearchParams({ week: String(Number(week)), ...(typeof team === "string" && { team }) })}`);
  redirect(await planned("", searchParams));
}
