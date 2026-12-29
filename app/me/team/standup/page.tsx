import { redirect } from "next/navigation";

/** The notes are on the team's plan now, with the sprint they're from. */
export default async function StandupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { week } = await searchParams;
  redirect(`/me/team/plan${typeof week === "string" && /^\d{1,2}$/.test(week) ? `?week=${week}` : ""}`);
}
