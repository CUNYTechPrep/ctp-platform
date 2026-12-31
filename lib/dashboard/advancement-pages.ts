// The pages about someone's own advancement, which share one entry of the menu, and which of them they have. Each page asks this too (app/me/advancement/open.ts).

import type { BadgeToSee } from "../badges/badges";
import { fellowPlace, type HomeworkViewer } from "../homework/access";
import { TEAM_BADGES } from "../team-badges/sets";

const ADVANCEMENT_PAGES = [
  { url: "/me/advancement", title: "Your level" },
  { url: "/me/advancement/evidence", title: "Evidence" },
  { url: "/me/advancement/weeks", title: "Week by week" },
  { url: "/me/advancement/badges", title: "Badges and kudos" },
  { url: "/me/advancement/standups", title: "Standup notes" },
] as const;
export type AdvancementPath = (typeof ADVANCEMENT_PAGES)[number]["url"];
export type AdvancementPages = readonly { url: AdvancementPath; title: string }[];

/** Someone who was never a fellow can have a role badge, and then only the page with their badges. Someone who was dropped keeps what they did, without the weeks. */
export function advancementPages(viewer: HomeworkViewer, badges: readonly BadgeToSee[]): AdvancementPages {
  const onLadder = badges.some(({ kind }) => kind === "LEVEL");
  const has: Record<AdvancementPath, boolean> = {
    "/me/advancement": onLadder,
    "/me/advancement/evidence": onLadder,
    "/me/advancement/weeks": fellowPlace(viewer) !== null,
    "/me/advancement/badges": true,
    // Also from a track they were in before.
    "/me/advancement/standups": viewer.places.some(({ role, track }) => role === "FELLOW" && TEAM_BADGES[track] !== undefined),
  };
  return ADVANCEMENT_PAGES.filter(({ url }) => has[url]);
}

/** Where the parts are that the page had when it was one, by their id then. The ones on the first page stay. */
export const OLD_PARTS: Readonly<Record<string, string>> = {
  "self-advocacy": "/me/advancement/evidence",
  weeks: "/me/advancement/weeks",
  "own-classes": "/me/advancement/weeks",
  "role-badges": "/me/advancement/badges",
  kudos: "/me/advancement/badges#kudos",
  standups: "/me/advancement/standups",
};
