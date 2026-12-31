import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { COHORT_PEOPLE } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { listCohorts } from "@/lib/cohorts/service";
import { can } from "@/lib/permissions";

import { CohortsView } from "./cohorts-view";

export const metadata: Metadata = { title: "Cohorts | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** Opens on the cohort that's running. The list is one press away, and here when none is running or more than one. */
export default async function CohortsPage({ searchParams }: { searchParams: Promise<{ all?: string | string[] }> }) {
  const { user } = await requirePermission("/admin/cohorts", COHORT_PEOPLE);
  const cohorts = await withViewer((_session, db) => listCohorts(db));
  const running = cohorts.filter(({ when }) => when === "now");
  if ((await searchParams).all === undefined && running.length === 1) redirect(`/admin/cohorts/${running[0]!.slug}`);
  return <CohortsView cohorts={cohorts} manages={can(user, "cohorts.manage")} />;
}
