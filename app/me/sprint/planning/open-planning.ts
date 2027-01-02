import type { Db } from "@/lib/auth/store";
import { sharesRepo } from "@/lib/brainstorm/shared-service";
import { loadOwnSprints, type OwnSprint } from "@/lib/team-plan/sprints";

import { openSprint, type TeamSearch } from "../../team/open-team";

type About = Parameters<Parameters<typeof openSprint>[1]>[1];

/** Opens one page of Planning, for someone on the team. `load` gets what only that page needs. */
export async function openPlanning<T>(searchParams: TeamSearch, load: (db: Db, about: Pick<About, "userId" | "roles" | "now" | "team"> & { sprint: OwnSprint }) => Promise<T>) {
  const { page, loaded } = await openSprint(searchParams, async (db, { userId, roles, now, team, asked, sprint: its }) => {
    // In the last class of a sprint they plan the next one, and that's what this page is for.
    const last = its.sprints.at(-1)!;
    const next = asked.sprint === null && !its.open.plan && last > its.sprint ? (await loadOwnSprints(db, userId, { sprint: last, week: null }, now)).find(({ id }) => id === team.id) : undefined;
    const sprint = next?.open.plan ? next : its;
    return { sprint, shares: await sharesRepo(db, team.repoUrl, now), loaded: await load(db, { userId, roles, now, team, sprint }) };
  });
  return { page: { ...page, sprint: loaded.sprint, shares: loaded.shares }, loaded: loaded.loaded };
}
