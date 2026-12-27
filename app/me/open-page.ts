import { redirect } from "next/navigation";

import type { Db } from "@/lib/auth/store";
import { DASHBOARD } from "@/lib/auth/redirect";
import { requireUser, viewerOf, withViewer, type CurrentSession } from "@/lib/auth/session";
import { hasPage, loadDashboard, type Dashboard, type DashboardPath } from "@/lib/dashboard/pages";
import type { Viewer } from "@/lib/profiles/visibility";

/**
 * Opens one page of the dashboard for the person who's signed in, and loads what's on it. It's only ever theirs, so there's no id in an
 * address. Someone who doesn't have that page goes to the first one.
 */
export async function openPage<T>(path: DashboardPath, load: (db: Db, about: Dashboard & { /** They, with what they may do. */ reader: CurrentSession["user"]; /** They, as a viewer of other people's profiles. */ seenBy: NonNullable<Viewer>; userId: string; now: Date }) => Promise<T>) {
  const session = await requireUser(path);
  const { user, profile } = session;
  const now = new Date();
  const opened = await withViewer(async (_session, db) => {
    const dashboard = await loadDashboard(db, user, now);
    return hasPage(dashboard.pages, path) ? { ...dashboard, data: await load(db, { ...dashboard, reader: user, seenBy: viewerOf(session)!, userId: user.id, now }) } : null;
  });
  if (!opened) redirect(DASHBOARD);
  const { viewer, pages, data } = opened;
  return { user, profile, viewer, data, now, frame: { publicId: profile.publicId, pages, current: path } };
}
