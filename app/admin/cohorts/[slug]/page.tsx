import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { COHORT_PEOPLE } from "@/lib/admin/scope";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { loadClosing } from "@/lib/cohorts/close";
import { loadCohort } from "@/lib/cohorts/service";
import { can } from "@/lib/permissions";
import { termFrom } from "@/lib/semesters";

import { CohortView } from "./cohort-view";

export const metadata: Metadata = { title: "Cohort | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function CohortPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ semester?: string | string[]; only?: string | string[] }> }) {
  const [{ slug }, { semester, only }] = await Promise.all([params, searchParams]);
  const { user } = await requirePermission(`/admin/cohorts/${encodeURIComponent(slug)}`, COHORT_PEOPLE);
  const cohort = await withViewer((_session, db) => loadCohort(db, user, slug));
  if (!cohort) notFound();
  const closing = can(user, "cohorts.manage") ? await getCodeUse().then((use) => withViewer((_session, db) => loadClosing(db, user, cohort.id, use))) : null;
  return <CohortView cohort={cohort} term={termFrom(semester) ?? cohort.running ?? "SPRING"} onlyUndecided={only === "undecided"} closing={closing} actor={{ roles: user.roles, staffRoles: user.staffRoles, extraPermissions: user.extraPermissions }} />;
}
