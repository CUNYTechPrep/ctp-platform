import { redirect } from "next/navigation";

import type { Db } from "@/lib/auth/store";
import type { Role } from "@/lib/roles";
import { sharesRepo } from "@/lib/brainstorm/shared-service";
import { loadOwnTeams, type TeamProgress } from "@/lib/team-badges/service";
import { loadOwnSprints, type Asked, type OwnSprint } from "@/lib/team-plan/sprints";

import { openPage } from "../open-page";
import { planSearch, type PlanSearch } from "../sprint/search";

export type TeamSearch = PlanSearch & Promise<{ team?: string | string[]; timeline?: string | string[]; show?: string | string[] }>;
type About = { userId: string; roles: readonly Role[]; now: Date; team: TeamProgress; asked: Asked };

/** It has sprints here. The others plan somewhere else, or have no project. */
export const plans = ({ plansHere, noProject }: TeamProgress) => plansHere && !noProject;

async function open<T>(searchParams: TeamSearch, sprints: boolean, load: (db: Db, about: About) => Promise<T>) {
  const asked = await planSearch(searchParams);
  const { team: wanted } = await searchParams;
  const { data, frame } = await openPage("/me/team", async (db, { seenBy, userId, reader, now }) => {
    const all = await loadOwnTeams(db, seenBy, now);
    const teams = sprints ? all.filter(plans) : all;
    const named = all.find(({ id }) => id === wanted);
    const team = named ? teams.find(({ id }) => id === named.id) : teams[0];
    // That team, or every one of theirs, has no sprints here.
    if (!team) return all.length > 0 ? { elsewhere: named?.id } : null;
    return { page: { teams: teams.map(({ id, name }) => ({ id, name })), team }, more: await load(db, { userId, roles: reader.roles, now, team, asked }) };
  });
  // They were taken off their last team a moment ago.
  if (!data) redirect("/me");
  if (!data.page) redirect(data.elsewhere ? `/me/team?${new URLSearchParams({ team: data.elsewhere })}` : "/me/team");
  return { page: { frame, ...data.page }, more: data.more };
}

/** Opens a page of one of someone's own teams. Without a team in the address, or with one they aren't on, it's their first one. */
export const openTeam = <T>(searchParams: TeamSearch, load: (db: Db, about: About) => Promise<T>) => open(searchParams, false, load);

/** Opens a page under Sprint, which only has the teams that plan here. A team without sprints goes to its own page. */
export async function openSprint<T>(searchParams: TeamSearch, load: (db: Db, about: About & { sprint: OwnSprint }) => Promise<T>) {
  const { page, more } = await open(searchParams, true, async (db, about) => {
    const sprint = (await loadOwnSprints(db, about.userId, about.asked, about.now)).find(({ id }) => id === about.team.id);
    if (!sprint) return null;
    const [loaded, shares] = await Promise.all([load(db, { ...about, sprint }), sharesRepo(db, about.team.repoUrl, about.now)]);
    return { sprint, shares, loaded };
  });
  // Staff turned planning off a moment ago.
  if (!more) redirect(`/me/team?${new URLSearchParams({ team: page.team.id })}`);
  return { page: { ...page, sprint: more.sprint, shares: more.shares }, loaded: more.loaded };
}
