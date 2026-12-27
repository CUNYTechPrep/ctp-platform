import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { routerWith } from "@/lib/ai/create-router-key";
import { isCheck, notChecked, routerCanCheck, saveResponse } from "@/lib/ai/router-answer";
import { limitsSchema, saveRouterLimits } from "@/lib/ai/router-limits";
import { errorResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// PUT /api/admin/router-limits: staff only. Sets what every key of the classroom router can spend, and the tokens of a request.
// With ?check=1 it only says whether all keys together still fit in what there is.
export async function PUT(request: Request) {
  return withPermission(request, "router.limits", async ({ db, actorId }) => {
    const parsed = limitsSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Every limit has to be a number. Tokens are whole numbers.");
    const check = isCheck(request);
    if (!saysWhy(parsed.data.note, !check)) return errorResponse(422, "validation", NOTE_NEEDED);
    if (check && !(await routerCanCheck())) return notChecked();
    return saveResponse(await saveRouterLimits(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_LIMITS_TOKEN"), { actorId, check, ...parsed.data }), check);
  });
}
