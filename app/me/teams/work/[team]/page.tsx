import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { workPlaces } from "@/lib/team-badges/work";
import { loadPlanToRead } from "@/lib/team-plan/service";
import { loadSprintToRead } from "@/lib/team-plan/sprints";

import { openPage } from "../../../open-page";
import { PlanToReadView, SprintToReadView } from "../../../team/plan/plan-view";
import { planSearch, type PlanSearch } from "../../../team/plan/search";

export const metadata: Metadata = { title: "A team's plan | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** One team's plan, for whoever may see who's doing what there. */
export default async function PlanToReadPage({ params, searchParams }: { params: Promise<{ team: string }>; searchParams: PlanSearch }) {
  const { team } = await params;
  const { tab, week, sprint } = await planSearch(searchParams);
  if (tab === "sprint") {
    const { data, frame } = await openPage("/me/teams", async (db, { viewer, reader, now }) => loadSprintToRead(db, await workPlaces(db, viewer, reader, now), reader, team, sprint, now));
    return data ? <SprintToReadView frame={frame} team={data} /> : notFound();
  }
  const { data, frame } = await openPage("/me/teams", async (db, { viewer, reader, now }) => loadPlanToRead(db, await workPlaces(db, viewer, reader, now), team, week, now));
  return data ? <PlanToReadView frame={frame} tab={tab} team={data} /> : notFound();
}
