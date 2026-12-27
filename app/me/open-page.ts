import { redirect } from "next/navigation";

import type { Db } from "@/lib/auth/store";
import { DASHBOARD } from "@/lib/auth/redirect";
import { requireUser, withViewer, type CurrentSession } from "@/lib/auth/session";
import { hasPage, loadDashboard, type Dashboard, type DashboardPath } from "@/lib/dashboard/pages";

/**
 * Opens one page of the dashboard for the person who's signed in, and loads what's on it. It's only ever theirs, so there's no id in an
 * address. Someone who doesn't have that page goes to the first one.
 */
export async function openPage<T>(path: DashboardPath, load: (db: Db, about: Dashboard & { /** They, with what they may do. */ reader: CurrentSession["user"]; userId: string; now: Date }) => Promise<T>) {
  const { user, profile } = await requireUser(path);
  const now = new Date();
  const opened = await withViewer(async (_session, db) => {
    const dashboard = await loadDashboard(db, user, now);
    return hasPage(dashboard.pages, path) ? { ...dashboard, data: await load(db, { ...dashboard, reader: user, userId: user.id, now }) } : null;
  });
  if (!opened) redirect(DASHBOARD);
  const { viewer, pages, data } = opened;
  return { user, profile, viewer, data, now, frame: { publicId: profile.publicId, pages, current: path } };
}
