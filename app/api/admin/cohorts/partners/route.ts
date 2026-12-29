import { withPermission } from "@/lib/admin/staff-request";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { partnerSchema } from "@/lib/cohorts/cohorts";
import { setPartner } from "@/lib/cohorts/service";

export const dynamic = "force-dynamic";

// POST /api/admin/cohorts/partners: staff only. Says that an EPL partner works with a cohort, or not anymore.
export async function POST(request: Request) {
  return withPermission(request, "cohorts.manage", async ({ db, actorId }) => {
    const parsed = partnerSchema.safeParse(await readJson(request));
    if (!parsed.success) return wrong(parsed.error);
    const result = await setPartner(db, { actorId, ...parsed.data });
    if (result.ok) await endPartnerKeys(db, actorId);
    return cohortAnswer(result);
  });
}
