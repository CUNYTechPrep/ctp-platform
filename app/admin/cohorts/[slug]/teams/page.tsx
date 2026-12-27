import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { COHORT_PEOPLE } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { loadTeams } from "@/lib/teams/service";

import { TeamsView } from "./teams-view";

export const metadata: Metadata = { title: "Teams | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TeamsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user } = await requirePermission(`/admin/cohorts/${encodeURIComponent(slug)}/teams`, COHORT_PEOPLE);
  const page = await withViewer((_session, db) => loadTeams(db, user, slug));
  if (!page) notFound();
  return <TeamsView page={page} />;
}
