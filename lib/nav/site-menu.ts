// The menu of whoever is signed in. Once for each request, because the layout and some pages both need it. Server only.

import { cache } from "react";

import { teachingNow } from "../admin/managers";
import { getSession, withViewer, type SessionUser } from "../auth/session";
import type { Db } from "../auth/store";
import { docsPlaces } from "../class-docs/access";
import { loadDashboard } from "../dashboard/pages";
import { hasHomework } from "../homework/access";
import { isOnStaff } from "../permissions";
import { loadReader, takesNotes } from "../team-notes/service";
import { mayOpenWork } from "../team-badges/work";
import { NO_MENU, type SiteMenu } from "./links";
import { menuFor } from "./menu";

export async function loadSiteMenu(db: Db, user: SessionUser, now: Date): Promise<SiteMenu> {
  const { viewer, pages, boards } = await loadDashboard(db, user, now);
  const helps = user.roles.includes("INSTRUCTOR") || user.roles.includes("TA");
  const [reader, teaching, docs, teams] = await Promise.all([
    loadReader(db, viewer),
    helps ? teachingNow(db, user.id, now) : [],
    // Everyone with homework has the class docs too. The staff of a track read those of its sections.
    isOnStaff(user) && !hasHomework(user.roles, viewer) ? docsPlaces(db, viewer, user, now) : [],
    db.teamMember.count({ where: { userId: user.id } }),
  ]);
  return menuFor({ who: user, viewer, own: pages, work: boards.some((place) => mayOpenWork(viewer, user, place)), notes: takesNotes(reader), teaches: teaching.some(({ role }) => role === "INSTRUCTOR"), looksAfter: teaching.length > 0, docs: docs.length > 0, teams: teams > 0 });
}

export const siteMenu = cache(async (): Promise<SiteMenu> => {
  if (!(await getSession())) return NO_MENU;
  return withViewer((session, db) => (session ? loadSiteMenu(db, session.user, new Date()) : Promise.resolve(NO_MENU)));
});
