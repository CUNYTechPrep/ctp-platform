import { withPermission } from "@/lib/admin/staff-request";
import { routerWith } from "@/lib/ai/create-router-key";
import { isCheck, notChecked, routerCanCheck, saveResponse } from "@/lib/ai/router-answer";
import { keyLimitsSchema, saveKeyLimits } from "@/lib/ai/router-limits";
import { errorResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// PUT /api/admin/router-keys/limits: staff only. Limits for one key, in place of the ones for every key.
// With ?check=1 it only says whether all keys together still fit in what there is.
export async function PUT(request: Request) {
  return withPermission(request, "keys.manage", async ({ db, actorId }) => {
    const parsed = keyLimitsSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a key. Every limit has to be a number.");
    const check = isCheck(request);
    if (check && !(await routerCanCheck())) return notChecked();
    return saveResponse(await saveKeyLimits(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_LIMITS_TOKEN"), { actorId, check, ...parsed.data }), check);
  });
}
