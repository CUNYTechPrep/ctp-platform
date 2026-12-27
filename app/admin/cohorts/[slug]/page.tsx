import type { Metadata } from "next";

import { MovedParts } from "@/components/ctp/moved-parts";
import { COHORT_PEOPLE } from "@/lib/admin/scope";
import { requirePermission } from "@/lib/auth/session";
import { countPaused } from "@/lib/cohorts/close";
import { can } from "@/lib/permissions";
import { termFrom } from "@/lib/semesters";

import { oldParts } from "./cohort-frame";
import { CohortView } from "./cohort-view";
import { openCohort } from "./open-cohort";

export const metadata: Metadata = { title: "Cohort | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function CohortPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ semester?: string | string[]; only?: string | string[] }> }) {
  const [{ slug }, { semester, only }] = await Promise.all([params, searchParams]);
  const { user } = await requirePermission(`/admin/cohorts/${encodeURIComponent(slug)}`, COHORT_PEOPLE);
  const { cohort, actor, more } = await openCohort(user, slug, "members", async (db, { cohort, actor }) => (can(actor, "cohorts.manage") ? countPaused(db, cohort.id) : null));
  return (
    <>
      <MovedParts parts={oldParts(cohort.slug)} />
      <CohortView cohort={cohort} term={termFrom(semester) ?? cohort.running ?? "SPRING"} onlyUndecided={only === "undecided"} paused={more ?? undefined} actor={actor} />
    </>
  );
}
