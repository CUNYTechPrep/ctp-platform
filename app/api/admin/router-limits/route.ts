import { withStaff } from "@/lib/admin/staff-request";
import { forgetCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { limitsSchema, saveRouterLimits } from "@/lib/ai/router-limits";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// PUT /api/admin/router-limits: staff only. Sets what every key of the classroom router can spend, and the tokens of a request.
export async function PUT(request: Request) {
  return withStaff(request, async ({ db, actorId }) => {
    const parsed = limitsSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Every limit has to be a number. Tokens are whole numbers.");
    const result = await saveRouterLimits(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_LIMITS_TOKEN"), { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 422 ? "validation" : result.status === 404 ? "not_found" : "unavailable", result.message);
    forgetCodeUse();
    return jsonResponse({ ok: true });
  });
}
