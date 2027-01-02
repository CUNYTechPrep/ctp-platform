import type { Db } from "@/lib/auth/store";
import { loadOwnSprints, type OwnSprint } from "@/lib/team-plan/sprints";

import { openSprint, type TeamSearch } from "../../team/open-team";

type About = Parameters<Parameters<typeof openSprint>[1]>[1];

/** Opens one page of Planning, for someone on the team. `load` gets what only that page needs. */
export async function openPlanning<T>(searchParams: TeamSearch, load: (db: Db, about: Pick<About, "userId" | "roles" | "now" | "team"> & { sprint: OwnSprint }) => Promise<T>) {
  const { page, loaded } = await openSprint(searchParams, async (db, { userId, roles, now, team, asked, sprint: its }) => {
    const { plan } = its.opens;
    const sprint = (asked.sprint === null && plan !== null && plan !== its.sprint ? (await loadOwnSprints(db, userId, { sprint: plan, week: null }, now)).find(({ id }) => id === team.id) : undefined) ?? its;
    return { sprint, loaded: await load(db, { userId, roles, now, team, sprint }) };
  });
  return { page: { ...page, sprint: loaded.sprint }, loaded: loaded.loaded };
}
