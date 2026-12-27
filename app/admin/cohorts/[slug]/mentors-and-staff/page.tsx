import type { Metadata } from "next";

import { COHORT_PEOPLE } from "@/lib/admin/scope";
import { requirePermission } from "@/lib/auth/session";

import { openCohort } from "../open-cohort";
import { CohortOthersView } from "./others-view";

export const metadata: Metadata = { title: "Mentors and staff of a cohort | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function CohortOthersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user } = await requirePermission(`/admin/cohorts/${encodeURIComponent(slug)}/mentors-and-staff`, COHORT_PEOPLE);
  const { cohort, actor } = await openCohort(user, slug, "others");
  return <CohortOthersView cohort={cohort} actor={actor} />;
}
