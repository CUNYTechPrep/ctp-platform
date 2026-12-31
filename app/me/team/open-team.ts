import { redirect } from "next/navigation";

import type { Db } from "@/lib/auth/store";
import { canBrainstorm } from "@/lib/brainstorm/service";
import type { Role } from "@/lib/roles";
import { loadOwnTeams, type TeamProgress } from "@/lib/team-badges/service";
import { loadOwnSprints, type Asked } from "@/lib/team-plan/sprints";

import { openPage } from "../open-page";
import { planSearch, type PlanSearch } from "./plan/search";

export type TeamSearch = PlanSearch & Promise<{ team?: string | string[]; timeline?: string | string[]; show?: string | string[]; from?: string | string[] }>;

/** Opens a page of one of someone's own teams. Without a team in the address, or with one they aren't on, it's their first one. */
export async function openTeam<T>(searchParams: TeamSearch, load: (db: Db, about: { userId: string; roles: readonly Role[]; now: Date; team: TeamProgress; asked: Asked }) => Promise<T>) {
  const asked = await planSearch(searchParams);
  const { team: wanted } = await searchParams;
  const { data, frame } = await openPage("/me/team", async (db, { seenBy, userId, reader, now }) => {
    const [teams, brainstorm] = await Promise.all([loadOwnTeams(db, seenBy, now), canBrainstorm(db, { userId, roles: reader.roles }, now)]);
    const team = teams.find(({ id }) => id === wanted) ?? teams[0];
    return team && { page: { teams: teams.map(({ id, name }) => ({ id, name })), team, brainstorm }, more: await load(db, { userId, roles: reader.roles, now, team, asked }) };
  });
  // They were taken off their last team a moment ago.
  if (!data) redirect("/me");
  return { page: { frame, ...data.page }, more: data.more };
}

/** The sprint of that team that they asked for. Null when it plans somewhere else. */
export const sprintOf = async (db: Db, { userId, now, team, asked }: { userId: string; now: Date; team: TeamProgress; asked: Asked }) => (await loadOwnSprints(db, userId, asked, now)).find(({ id }) => id === team.id) ?? null;
