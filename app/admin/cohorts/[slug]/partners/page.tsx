import type { Metadata } from "next";

import { COHORT_PEOPLE } from "@/lib/admin/scope";
import { requirePermission } from "@/lib/auth/session";

import { openCohort } from "../open-cohort";
import { CohortPartnersView } from "./partners-view";

export const metadata: Metadata = { title: "EPL partners of a cohort | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function CohortPartnersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user } = await requirePermission(`/admin/cohorts/${encodeURIComponent(slug)}/partners`, COHORT_PEOPLE);
  const { cohort, actor } = await openCohort(user, slug, "partners");
  return <CohortPartnersView cohort={cohort} actor={actor} />;
}
