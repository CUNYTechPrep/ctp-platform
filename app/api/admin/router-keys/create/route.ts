import { withStaff } from "@/lib/admin/staff-request";
import { forgetCodeUse } from "@/lib/ai/classroom-router-usage";
import { createKeySchema, createRouterKey, keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// POST /api/admin/router-keys/create: staff only. Makes a key for a fellow, a TA, an instructor or staff. The
// answer is the only time that anyone sees the key.
export async function POST(request: Request) {
  return withStaff(request, async ({ db, actorId }) => {
    const parsed = createKeySchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a person and what the key is for.");
    const env = await readRuntimeEnv();
    const result = await createRouterKey(db, keyMaker(env), { actorId, ...parsed.data }, fetch, routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"));
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : result.status === 409 ? "conflict" : result.status === 422 ? "validation" : "unavailable", result.message);
    forgetCodeUse();
    return jsonResponse({ key: result.key, linked: result.linked, recorded: result.recorded, expires: result.expires }, 201);
  });
}
