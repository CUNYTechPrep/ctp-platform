import { withPermission } from "@/lib/admin/staff-request";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { memberSchema } from "@/lib/cohorts/cohorts";
import { setMember } from "@/lib/cohorts/service";

export const dynamic = "force-dynamic";

// POST /api/admin/cohorts/members: staff only. Puts one person in a cohort, or takes one out.
export async function POST(request: Request) {
  return withPermission(request, "cohorts.manage", async ({ db, actorId }) => {
    const parsed = memberSchema.safeParse(await readJson(request));
    if (!parsed.success) return wrong(parsed.error);
    const result = await setMember(db, { actorId, ...parsed.data });
    if (result.ok) await endPartnerKeys(db, actorId);
    return cohortAnswer(result);
  });
}
