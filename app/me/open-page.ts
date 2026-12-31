import { redirect } from "next/navigation";

import type { Db } from "@/lib/auth/store";
import { DASHBOARD } from "@/lib/auth/redirect";
import { fellowPlace } from "@/lib/homework/access";
import { requireUser, viewerOf, withViewer, type CurrentSession } from "@/lib/auth/session";
import { hasPage, loadDashboard, type Dashboard, type DashboardPath } from "@/lib/dashboard/pages";
import type { Viewer } from "@/lib/profiles/visibility";

/**
 * Opens one page of the dashboard for the person who's signed in, and loads what's on it. It's only ever theirs, so there's no id in an
 * address. Someone who doesn't have that page goes to the first one, and from the old homework page a fellow goes to their homework.
 * `at` is the address to come back to after signing in, for a page that belongs to one of these.
 */
export async function openPage<T>(path: DashboardPath, load: (db: Db, about: Dashboard & { /** They, with what they may do. */ reader: CurrentSession["user"]; /** They, as a viewer of other people's profiles. */ seenBy: NonNullable<Viewer>; userId: string; now: Date }) => Promise<T>, at: string = path) {
  const session = await requireUser(at);
  const { user, profile } = session;
  const now = new Date();
  let elsewhere: string = DASHBOARD;
  const opened = await withViewer(async (_session, db) => {
    const dashboard = await loadDashboard(db, user, now);
    if (!hasPage(dashboard.pages, path)) {
      if (path === "/me/homework" && fellowPlace(dashboard.viewer) !== null) elsewhere = "/homework";
      return null;
    }
    return { ...dashboard, data: await load(db, { ...dashboard, reader: user, seenBy: viewerOf(session)!, userId: user.id, now }) };
  });
  if (!opened) redirect(elsewhere);
  const { viewer, pages, data } = opened;
  return { user, profile, viewer, data, now, frame: { pages, current: path } };
}
