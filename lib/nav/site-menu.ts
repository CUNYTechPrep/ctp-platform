// The menu of whoever is signed in. Once for each request, because the layout and some pages both need it. Server only.

import { cache } from "react";

import { teachingNow } from "../admin/managers";
import { getSession, withViewer, type SessionUser } from "../auth/session";
import type { Db } from "../auth/store";
import { linksToDocs } from "../class-docs/access";
import { teachesOrHelpsNow } from "../cohorts/dropped";
import { loadDashboard } from "../dashboard/pages";
import { hasHomework } from "../homework/access";
import { loadReader, takesNotes } from "../team-notes/service";
import { mayOpenWork } from "../team-badges/work";
import { NO_MENU, type SiteMenu } from "./links";
import { menuFor } from "./menu";

export async function loadSiteMenu(db: Db, user: SessionUser, now: Date): Promise<SiteMenu> {
  const { viewer, pages, boards } = await loadDashboard(db, user, now);
  const helps = user.roles.includes("INSTRUCTOR") || user.roles.includes("TA");
  const [reader, teaching, looksAfter, teams] = await Promise.all([
    loadReader(db, viewer),
    helps ? teachingNow(db, user.id, now) : [],
    // The same question as the page asks (lib/platform/access.ts), so also before their semester starts.
    helps && teachesOrHelpsNow(db, user.id, now),
    db.teamMember.count({ where: { userId: user.id } }),
  ]);
  return menuFor({ who: user, viewer, own: pages, work: boards.some((place) => mayOpenWork(viewer, user, place)), notes: takesNotes(reader), teaches: teaching.some(({ role }) => role === "INSTRUCTOR"), looksAfter, docs: linksToDocs(viewer, user, hasHomework(user.roles, viewer)), teams: teams > 0 });
}

export const siteMenu = cache(async (): Promise<SiteMenu> => {
  if (!(await getSession())) return NO_MENU;
  return withViewer((session, db) => (session ? loadSiteMenu(db, session.user, new Date()) : Promise.resolve(NO_MENU)));
});
