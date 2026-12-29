import { withPermission } from "@/lib/admin/staff-request";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { readCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { forgetRouter } from "@/lib/ai/router-answer";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { finishCohort } from "@/lib/cohorts/close";
import { finishSchema } from "@/lib/cohorts/cohorts";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// POST /api/admin/cohorts/finish: staff only. Makes the fellows of a cohort that is over alumni, and pauses their keys that aren't a team's.
export async function POST(request: Request) {
  return withPermission(request, "cohorts.manage", async ({ db, actorId }) => {
    const parsed = finishSchema.safeParse(await readJson(request));
    if (!parsed.success) return wrong(parsed.error);
    const env = await readRuntimeEnv();
    const result = await finishCohort(db, { router: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"), readUse: () => readCodeUse(env) }, { actorId, now: new Date(), ...parsed.data });
    // The partners aren't on its teams' projects anymore.
    if (result.ok) await endPartnerKeys(db, actorId);
    // Some keys can be paused, also when it stopped halfway.
    forgetRouter();
    return cohortAnswer(result);
  });
}
