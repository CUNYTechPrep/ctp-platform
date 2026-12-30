import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TeamsTabs } from "@/app/teaching/teams-tabs";
import { loadTeamWork, workPlaces } from "@/lib/team-badges/work";

import { openPage } from "../../open-page";
import { WorkView } from "./work-view";

export const metadata: Metadata = { title: "Who's doing what | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

/** For the TAs, instructors and staff of a track. A fellow goes to the badges, which they may see. */
export default async function TeamWorkPage({ searchParams }: { searchParams: Search }) {
  const { board, section, week } = await searchParams;
  const { data, frame } = await openPage("/me/teams", async (db, { viewer, reader, now }) => {
    const places = await workPlaces(db, viewer, reader, now);
    const place = places.find(({ id }) => id === board) ?? places[0];
    return place ? { places, work: await loadTeamWork(db, place, { viewer, section: typeof section === "string" ? section : null, week: typeof week === "string" && /^\d{1,2}$/.test(week) ? Number(week) : null, now }) } : null;
  });
  if (!data) redirect("/me/teams");
  return (
    <>
      <TeamsTabs current="/me/teams/work" board={data.work.place.id} section={data.work.section} />
      <WorkView frame={frame} {...data} />
    </>
  );
}
