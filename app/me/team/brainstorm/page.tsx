import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** The board is the Planning tab of the team's page now. That page decides who may open it. */
export default async function OldBoardPage({ searchParams }: { searchParams: Promise<{ team?: string | string[]; sprint?: string | string[] }> }) {
  const { team, sprint } = await searchParams;
  const kept = new URLSearchParams({ ...(typeof team === "string" && { team }), ...(typeof sprint === "string" && { sprint }) });
  redirect(`/me/team/planning${kept.size > 0 ? `?${kept}` : ""}`);
}
