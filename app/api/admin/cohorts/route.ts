import { withPermission } from "@/lib/admin/staff-request";
import { routerWith } from "@/lib/ai/create-router-key";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { forgetRouter } from "@/lib/ai/router-answer";
import { jsonResponse, readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { resumeAfterReopening } from "@/lib/cohorts/close";
import { cohortSchema } from "@/lib/cohorts/cohorts";
import { saveCohort } from "@/lib/cohorts/service";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// POST /api/admin/cohorts: staff only. Adds a cohort, or changes the name and days of one. A later last day resumes the fellows' keys that finishing it paused.
export async function POST(request: Request) {
  return withPermission(request, "cohorts.manage", async ({ db, actorId }) => {
    const parsed = cohortSchema.safeParse(await readJson(request));
    if (!parsed.success) return wrong(parsed.error);
    const saved = await saveCohort(db, { actorId, ...parsed.data });
    if (!saved.ok || parsed.data.id === null) return cohortAnswer(saved);
    const resumed = await resumeAfterReopening(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_PAUSE_TOKEN"), { actorId, cohortId: parsed.data.id, now: new Date() });
    if (resumed.keys > 0) forgetRouter();
    // Someone can have left a partner's project while the cohort was finished, and then that key stops for good.
    await endPartnerKeys(db, actorId);
    return jsonResponse({ ...saved, ...resumed });
  });
}
