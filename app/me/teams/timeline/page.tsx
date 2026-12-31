import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** The timeline is on This week now, which decides who may open it. An old link keeps its section. */
export default async function OldTeamsTimelinePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { section, show } = await searchParams;
  redirect(`/me/teams/work?${new URLSearchParams({ ...(typeof section === "string" && { section }), timeline: "open", ...(show === "all" && { show: "all" }) })}`);
}
