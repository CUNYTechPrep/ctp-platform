import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** The timeline is on the team's page now, which decides who may open it. */
export default async function OldTimelinePage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const { show } = await searchParams;
  redirect(`/me/team?timeline=open${show === "all" ? "&show=all" : ""}`);
}
