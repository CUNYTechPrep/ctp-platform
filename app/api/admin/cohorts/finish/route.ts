import { withPermission } from "@/lib/admin/staff-request";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { finishSchema } from "@/lib/cohorts/cohorts";
import { finishCohort } from "@/lib/cohorts/service";

export const dynamic = "force-dynamic";

// POST /api/admin/cohorts/finish: staff only. Makes the fellows of a cohort that is over alumni.
export async function POST(request: Request) {
  return withPermission(request, "cohorts.manage", async ({ db, actorId }) => {
    const parsed = finishSchema.safeParse(await readJson(request));
    return parsed.success ? cohortAnswer(await finishCohort(db, { actorId, ...parsed.data })) : wrong(parsed.error);
  });
}
