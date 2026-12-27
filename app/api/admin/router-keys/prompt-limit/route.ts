import { withPermission } from "@/lib/admin/staff-request";
import { forgetCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { promptLimitSchema, savePromptLimit } from "@/lib/ai/router-limits";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// PUT /api/admin/router-keys/prompt-limit: staff only. Lets one key send longer prompts than the others.
export async function PUT(request: Request) {
  return withPermission(request, "keys.manage", async ({ db, actorId }) => {
    const parsed = promptLimitSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a key, and type a whole number of tokens.");
    const result = await savePromptLimit(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_LIMITS_TOKEN"), { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 422 ? "validation" : result.status === 404 ? "not_found" : "unavailable", result.message);
    forgetCodeUse();
    return jsonResponse({ ok: true });
  });
}
