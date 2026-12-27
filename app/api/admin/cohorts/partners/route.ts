import { withPermission } from "@/lib/admin/staff-request";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { partnerSchema } from "@/lib/cohorts/cohorts";
import { setPartner } from "@/lib/cohorts/service";

export const dynamic = "force-dynamic";

// POST /api/admin/cohorts/partners: staff only. Says that an EPL partner works with a cohort, or not anymore.
export async function POST(request: Request) {
  return withPermission(request, "cohorts.manage", async ({ db, actorId }) => {
    const parsed = partnerSchema.safeParse(await readJson(request));
    return parsed.success ? cohortAnswer(await setPartner(db, { actorId, ...parsed.data })) : wrong(parsed.error);
  });
}
