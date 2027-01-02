import { redirect } from "next/navigation";

import type { Db } from "@/lib/auth/store";
import { loadOwnSprints, type OwnSprint } from "@/lib/team-plan/sprints";

import { openTeam, type TeamSearch } from "../open-team";

type About = { userId: string; now: Date; roles: Parameters<Parameters<typeof openTeam>[1]>[1]["roles"]; sprint: OwnSprint };

/** Opens one page of the planning of a sprint, for someone on the team. `step` is the page's own part of the address, and `load` gets what only that page needs. */
export async function openPlanning<T>(step: "" | "/work" | "/roles" | "/start", searchParams: TeamSearch, load: (db: Db, about: About) => Promise<T>) {
  const { page, more } = await openTeam(searchParams, async (db, { userId, roles, now, team, asked }) => {
    const sprints = (sprint: number | null) => loadOwnSprints(db, userId, { sprint, week: null }, now);
    const all = await sprints(asked.sprint);
    const its = all.find(({ id }) => id === team.id);
    if (!its) return { sprint: null, elsewhere: all[0]?.id, asked: asked.sprint };
    // In the last class of a sprint they plan the next one, and that's what this page is for.
    const next = asked.sprint === null && !its.open.plan && its.sprints.at(-1)! > its.sprint ? (await sprints(its.sprints.at(-1)!)).find(({ id }) => id === team.id) : undefined;
    const sprint = next?.open.plan ? next : its;
    return { sprint, loaded: await load(db, { userId, roles, now, sprint }) };
  });
  if (more.sprint) return { page: { ...page, sprint: more.sprint }, loaded: more.loaded };
  // This team plans somewhere else, or has no project. Without a team in the address, it's the first one that plans here.
  const named = typeof (await searchParams).team === "string";
  redirect(more.elsewhere && !named ? `/me/team/planning${step}?${new URLSearchParams({ ...(more.asked !== null && { sprint: String(more.asked) }), team: more.elsewhere })}` : `/me/team?${new URLSearchParams({ team: page.team.id })}`);
}
