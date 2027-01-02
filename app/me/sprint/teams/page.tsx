import type { Metadata } from "next";

import { sprintPlaces } from "@/lib/team-badges/access";
import { mayOpenWork } from "@/lib/team-badges/work";
import { loadAnySprint } from "@/lib/team-plan/sprints";

import { openPage } from "../../open-page";
import { planSearch, type PlanSearch } from "../search";
import { AnySprintPage } from "./any-sprint-view";

export const metadata: Metadata = { title: "Every team's sprint | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** The sprint of any team, to look at. Without a team in the address it's their own, or the first one from A to Z. */
export default async function AnyTeamsSprintPage({ searchParams }: { searchParams: PlanSearch & Promise<{ team?: string | string[] }> }) {
  const asked = await planSearch(searchParams);
  const { team } = await searchParams;
  const { data, frame } = await openPage("/me/sprint/teams", async (db, { viewer, reader, now }) => {
    const places = await sprintPlaces(db, viewer, now);
    return loadAnySprint(db, { places, whole: places.filter((place) => mayOpenWork(viewer, reader, place)) }, reader, typeof team === "string" ? team : null, asked, now);
  });
  return <AnySprintPage frame={frame} {...data} picked={asked.sprint !== null} />;
}
