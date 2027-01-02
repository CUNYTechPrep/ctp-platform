import type { Metadata } from "next";

import { sharesRepo } from "@/lib/brainstorm/shared-service";
import { plansOnTeam, sprintPlaces } from "@/lib/team-badges/access";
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
  const { data, frame } = await openPage("/me/sprint/teams", async (db, { viewer, reader, userId, now }) => {
    const [places, plansWith] = await Promise.all([sprintPlaces(db, viewer, now), db.team.findMany({ where: plansOnTeam(userId, now), orderBy: { name: "asc" }, select: { id: true, repoUrl: true } })]);
    // The team they came from, when it's theirs.
    const from = plansWith.find(({ id }) => id === team) ?? plansWith[0];
    const [any, shares] = await Promise.all([
      loadAnySprint(db, { places, whole: places.filter((place) => mayOpenWork(viewer, reader, place)) }, reader, typeof team === "string" ? team : null, asked, now),
      from ? sharesRepo(db, from.repoUrl, now) : false,
    ]);
    return { ...any, own: from ? { team: plansWith.length > 1 ? from.id : null, shares } : null };
  });
  return <AnySprintPage frame={frame} {...data} />;
}
