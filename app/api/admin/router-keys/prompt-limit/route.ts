import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { forgetCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { promptLimitSchema, savePromptLimit } from "@/lib/ai/router-limits";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";
import { KEY_PERMISSIONS, routerKeyRefusal } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

// PUT /api/admin/router-keys/prompt-limit: staff only. Lets one key send longer prompts than the others.
export async function PUT(request: Request) {
  return withPermission(request, KEY_PERMISSIONS, async ({ db, actorId, who }) => {
    const parsed = promptLimitSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a key, and type a whole number of tokens.");
    if (!saysWhy(parsed.data.note)) return errorResponse(422, "validation", NOTE_NEEDED);
    const refusal = await routerKeyRefusal(db, who, parsed.data.routerId);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const result = await savePromptLimit(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_LIMITS_TOKEN"), { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 422 ? "validation" : result.status === 404 ? "not_found" : "unavailable", result.message);
    forgetCodeUse();
    return jsonResponse({ ok: true });
  });
}
