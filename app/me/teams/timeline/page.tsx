import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TeamsTabs } from "@/app/teaching/teams-tabs";
import { workPlaces } from "@/lib/team-badges/work";
import { loadPlaceTimeline } from "@/lib/team-plan/load-timeline";

import { openPage } from "../../open-page";
import { TeamsTimelineView } from "./teams-timeline-view";

export const metadata: Metadata = { title: "Timeline | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

/** Every team of a track, for its TAs, instructors and staff. A fellow goes to the badges, and has a timeline for the teams of their own project. */
export default async function TeamsTimelinePage({ searchParams }: { searchParams: Search }) {
  const { board, section, show } = await searchParams;
  const { data, frame } = await openPage("/me/teams", async (db, { viewer, reader, now }) => {
    const places = await workPlaces(db, viewer, reader, now);
    const place = places.find(({ id }) => id === board) ?? places[0];
    return place ? { places, of: await loadPlaceTimeline(db, place, typeof section === "string" ? section : null, now) } : null;
  });
  if (!data) redirect("/me/teams");
  return (
    <>
      <TeamsTabs current="/me/teams/timeline" board={data.of.place.id} section={data.of.section} />
      <TeamsTimelineView frame={frame} {...data} span={show === "all" ? "all" : "near"} />
    </>
  );
}
