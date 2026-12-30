import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { loadSharedTimelines } from "@/lib/team-plan/load-timeline";

import { openPage } from "../../open-page";
import { SharedTimelineView } from "./shared-timeline-view";

export const metadata: Metadata = { title: "Timeline | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** The teams that are connected with theirs, for the people on one of them. */
export default async function SharedTimelinePage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const { show } = await searchParams;
  const { data, frame } = await openPage("/me/team", (db, { userId, now }) => loadSharedTimelines(db, userId, now));
  if (data.length === 0) redirect("/me/team");
  return <SharedTimelineView frame={frame} shared={data} span={show === "all" ? "all" : "near"} />;
}
