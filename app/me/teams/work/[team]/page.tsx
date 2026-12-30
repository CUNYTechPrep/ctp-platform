import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { workPlaces } from "@/lib/team-badges/work";
import { loadSprintToRead } from "@/lib/team-plan/sprints";

import { openPage } from "../../../open-page";
import { PlanToReadView } from "../../../team/plan/plan-view";
import { planSearch, type PlanSearch } from "../../../team/plan/search";

export const metadata: Metadata = { title: "A team's plan | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** One team's plan, for whoever may see who's doing what there. */
export default async function PlanToReadPage({ params, searchParams }: { params: Promise<{ team: string }>; searchParams: PlanSearch }) {
  const { team } = await params;
  const asked = await planSearch(searchParams);
  const { data, frame } = await openPage("/me/teams", async (db, { viewer, reader, now }) => loadSprintToRead(db, await workPlaces(db, viewer, reader, now), reader, team, asked, now));
  return data ? <PlanToReadView frame={frame} team={data} /> : notFound();
}
