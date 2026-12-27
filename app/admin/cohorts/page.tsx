import type { Metadata } from "next";

import { COHORT_PEOPLE } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { listCohorts } from "@/lib/cohorts/service";
import { can } from "@/lib/permissions";

import { CohortsView } from "./cohorts-view";

export const metadata: Metadata = { title: "Cohorts | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function CohortsPage() {
  const { user } = await requirePermission("/admin/cohorts", COHORT_PEOPLE);
  const cohorts = await withViewer((_session, db) => listCohorts(db));
  return <CohortsView cohorts={cohorts} manages={can(user, "cohorts.manage")} />;
}
