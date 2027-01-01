import { redirect } from "next/navigation";

import { loadPick } from "@/lib/brainstorm/service";
import { isFlagEnabled } from "@/lib/experiments/flags";
import { getPublisher } from "@/lib/github/write";
import { loadOwnSprints } from "@/lib/team-plan/sprints";

import { openPage } from "../../open-page";
import { planSearch, type PlanSearch } from "./search";

export type PlanAsked = PlanSearch & Promise<{ team?: string | string[] }>;

/** Opens one page of a sprint's plan, for someone on the team. Without a team in the address it's their first one. */
export async function openPlan(searchParams: PlanAsked, { withWork = false } = {}) {
  const asked = await planSearch(searchParams);
  const { team: wanted } = await searchParams;
  const { data, frame } = await openPage("/me/team", async (db, { userId, reader, now }) => {
    const sprints = await loadOwnSprints(db, userId, { ...asked, week: null }, now);
    const team = sprints.find(({ id }) => id === wanted) ?? sprints[0];
    // Without the app's key nothing can be written, so there's nothing to pick with.
    const picks = withWork && team?.open.plan && !team.coming && (await getPublisher()) !== null && (await isFlagEnabled(db, "pick_work", { personId: userId, roles: reader.roles }));
    return { sprints, team, pick: picks ? await loadPick(db, userId, { teamId: team.id, sprint: team.sprint }, now) : null };
  });
  const { sprints, team, pick } = data;
  // Their team plans somewhere else, or has no project.
  if (!team) redirect("/me/team");
  return { frame, team, pick, teams: sprints.map(({ id, name }) => ({ id, name })) };
}
