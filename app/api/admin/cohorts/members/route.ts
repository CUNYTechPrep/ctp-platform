import { withPermission } from "@/lib/admin/staff-request";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { memberSchema } from "@/lib/cohorts/cohorts";
import { setMember } from "@/lib/cohorts/service";

export const dynamic = "force-dynamic";

// POST /api/admin/cohorts/members: staff only. Puts one person in a cohort, or takes one out.
export async function POST(request: Request) {
  return withPermission(request, "cohorts.manage", async ({ db, actorId }) => {
    const parsed = memberSchema.safeParse(await readJson(request));
    return parsed.success ? cohortAnswer(await setMember(db, { actorId, ...parsed.data })) : wrong(parsed.error);
  });
}
