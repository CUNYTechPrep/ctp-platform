import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { loadManager } from "@/lib/admin/managers";
import { COHORT_PEOPLE } from "@/lib/admin/scope";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { termFrom } from "@/lib/semesters";
import { loadTeams } from "@/lib/teams/service";

import { TeamsView } from "./teams-view";

export const metadata: Metadata = { title: "Teams | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TeamsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ semester?: string | string[] }> }) {
  const [{ slug }, { semester }] = await Promise.all([params, searchParams]);
  const { user } = await requirePermission(`/admin/cohorts/${encodeURIComponent(slug)}/teams`, COHORT_PEOPLE);
  const page = await withViewer(async (_session, db) => loadTeams(db, (await loadManager(db, user.id)) ?? { ...user, teaches: [] }, slug, termFrom(semester), { readCodeUse: getCodeUse }));
  if (!page) notFound();
  return <TeamsView page={page} actor={{ roles: user.roles, staffRoles: user.staffRoles, extraPermissions: user.extraPermissions }} />;
}
