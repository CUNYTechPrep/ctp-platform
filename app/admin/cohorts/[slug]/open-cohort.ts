import { notFound } from "next/navigation";

import type { Db } from "@/lib/auth/store";
import { withViewer, type CurrentSession } from "@/lib/auth/session";
import { loadCohort, type CohortPage, type CohortShows } from "@/lib/cohorts/service";
import type { Who } from "@/lib/permissions";

type About = { cohort: CohortPage; /** What the one who looks may do, and nothing else about them. */ actor: Who };

/** Loads one page of a cohort, with only the people that page is about. `more` loads the rest. The page asks for the permission first. */
export async function openCohort<T = null>(user: CurrentSession["user"], slug: string, shows: CohortShows, more?: (db: Db, about: About) => Promise<T>): Promise<About & { more: T | null }> {
  const actor: Who = { roles: user.roles, staffRoles: user.staffRoles, extraPermissions: user.extraPermissions };
  const found = await withViewer(async (_session, db) => {
    const cohort = await loadCohort(db, user, slug, { shows });
    return cohort && { cohort, more: more ? await more(db, { cohort, actor }) : null };
  });
  if (!found) notFound();
  return { ...found, actor };
}
