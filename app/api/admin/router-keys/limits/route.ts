import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { routerWith } from "@/lib/ai/create-router-key";
import { isCheck, notChecked, routerCanCheck, saveResponse } from "@/lib/ai/router-answer";
import { keyLimitsSchema, saveKeyLimits } from "@/lib/ai/router-limits";
import { errorResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";
import { KEY_PERMISSIONS, routerKeyRefusal } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

// PUT /api/admin/router-keys/limits: staff only. Limits for one key, in place of the ones for every key.
// With ?check=1 it only says whether all keys together still fit in what there is.
export async function PUT(request: Request) {
  return withPermission(request, KEY_PERMISSIONS, async ({ db, actorId, who }) => {
    const parsed = keyLimitsSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a key. Every limit has to be a number.");
    const refusal = await routerKeyRefusal(db, who, parsed.data.routerId);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const check = isCheck(request);
    if (!saysWhy(parsed.data.note, !check)) return errorResponse(422, "validation", NOTE_NEEDED);
    if (check && !(await routerCanCheck())) return notChecked();
    return saveResponse(await saveKeyLimits(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_LIMITS_TOKEN"), { actorId, check, ...parsed.data }), check);
  });
}
