import type { Metadata } from "next";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { requirePermission } from "@/lib/auth/session";
import { loadClosing } from "@/lib/cohorts/close";

import { openCohort } from "../open-cohort";
import { FinishView } from "./finish-view";

export const metadata: Metadata = { title: "Finish a cohort | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function FinishPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { user } = await requirePermission(`/admin/cohorts/${encodeURIComponent(slug)}/finish`, "cohorts.manage");
  const { cohort, actor, more } = await openCohort(user, slug, "members", async (db, { cohort, actor }) => loadClosing(db, actor, cohort.id, await getCodeUse()));
  return <FinishView cohort={cohort} closing={more!} actor={actor} />;
}
