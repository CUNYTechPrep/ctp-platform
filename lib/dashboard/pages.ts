// The pages of someone's own dashboard, and which of them they have. app/me/open-page.ts asks this for each page too.

import { hasOwnKeys } from "../ai/router-keys";
import type { Db } from "../auth/store";
import { badgesOnProfile, isOnLadder, type BadgeToSee } from "../badges/badges";
import { fellowPlace, loadHomeworkViewer, placeToRead, type HomeworkViewer } from "../homework/access";
import { isOnStaff } from "../permissions";
import type { Role } from "../roles";
import { boardPlaces, hasSprints, isOnTeam, sprintPlaces, type BoardPlace } from "../team-badges/access";

const PAGES = [
  { url: "/me", title: "Dashboard" },
  { url: "/me/advancement", title: "Advancement" },
  { url: "/me/sprint", title: "Sprint" },
  { url: "/me/sprint/teams", title: "Every team" },
  { url: "/me/team", title: "Your team" },
  { url: "/me/teams", title: "Sprint recap" },
  { url: "/me/homework", title: "Homework" },
  { url: "/me/ai", title: "Your AI" },
] as const;
export type DashboardPath = (typeof PAGES)[number]["url"];
export type DashboardPages = readonly { url: DashboardPath; title: string }[];
export type Dashboard = { viewer: HomeworkViewer; /** All of theirs, also the ones others don't see. */ badges: BadgeToSee[]; pages: DashboardPages; /** They have a router key, or could have one. */ keys: boolean; /** The teams they may see the badges of. */ boards: BoardPlace[] };


/** A fellow who was dropped still reads what they turned in, and for one who's in a section now that's on /homework. The help and the logs are for one who's in a section now. */
export function pagesFor(viewer: HomeworkViewer, badges: readonly BadgeToSee[], /** They have a router key, or could have one. */ keys = false, /** They're on a team now, one of them plans its sprints here, they may look at the sprint of any team, and there are teams they may see the badges of. */ teams = { own: false, sprints: false, any: false, all: false }): DashboardPages {
  const fellow = fellowPlace(viewer) !== null;
  const has: Record<DashboardPath, boolean> = { "/me": true, "/me/homework": !fellow && placeToRead(viewer) !== null, "/me/ai": fellow || keys, "/me/advancement": badges.length > 0, "/me/sprint": teams.sprints, "/me/sprint/teams": teams.any, "/me/team": teams.own, "/me/teams": teams.all };
  return PAGES.filter(({ url }) => has[url]);
}

export const hasPage = (pages: DashboardPages, path: DashboardPath) => pages.some(({ url }) => url === path);

/** Where the parts are that the dashboard had when it was one page, by their id then. Only the ones they have. */
export const oldParts = (pages: DashboardPages, viewer: HomeworkViewer): Record<string, string> => ({
  ...(hasPage(pages, "/me/homework") && { "homework-feed": "/me/homework" }),
  ...(fellowPlace(viewer) && { "homework-feed": "/homework", "ai-help": "/me/ai#ai-help", "agent-logs": "/me/ai#agent-logs" }),
  ...(hasPage(pages, "/me/advancement") && { badges: "/me/advancement" }),
});

export async function loadDashboard(db: Db, user: { id: string; githubLogin: string | null; roles: readonly Role[] }, now: Date): Promise<Dashboard> {
  const [viewer, rows, cohorts, keys] = await Promise.all([
    loadHomeworkViewer(db, user, now),
    db.badge.findMany({ where: { userId: user.id }, select: { kind: true, level: true, shown: true } }),
    db.cohortMembership.findMany({ where: { userId: user.id }, select: { role: true } }),
    hasOwnKeys(db, user.id),
  ]);
  const badges = badgesOnProfile(rows, { isOwner: true, onLadder: isOnLadder(user.roles, cohorts.map(({ role }) => role)) });
  const [own, sprints, looks, boards] = await Promise.all([isOnTeam(db, user.id, now), hasSprints(db, user.id, now), sprintPlaces(db, viewer, now), boardPlaces(db, viewer, isOnStaff(user), now)]);
  return { viewer, badges, keys, pages: pagesFor(viewer, badges, keys, { own, sprints, any: looks.length > 0, all: boards.length > 0 }), boards };
}
