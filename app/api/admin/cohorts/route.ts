import { withPermission } from "@/lib/admin/staff-request";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { cohortSchema } from "@/lib/cohorts/cohorts";
import { saveCohort } from "@/lib/cohorts/service";

export const dynamic = "force-dynamic";

// POST /api/admin/cohorts: staff only. Adds a cohort, or changes the name and days of one.
export async function POST(request: Request) {
  return withPermission(request, "cohorts.manage", async ({ db, actorId }) => {
    const parsed = cohortSchema.safeParse(await readJson(request));
    return parsed.success ? cohortAnswer(await saveCohort(db, { actorId, ...parsed.data })) : wrong(parsed.error);
  });
}
