import { withPermission } from "@/lib/admin/staff-request";
import { routerWith } from "@/lib/ai/create-router-key";
import { forgetRouter, refusalResponse } from "@/lib/ai/router-answer";
import { keyStateSchema, setKeyState } from "@/lib/ai/stop-router-key";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// POST /api/admin/router-keys/state: staff only. Pauses, resumes or turns off any key of the classroom router.
export async function POST(request: Request) {
  return withPermission(request, "keys.manage", async ({ db, actorId }) => {
    const parsed = keyStateSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a key and what to do with it.");
    const result = await setKeyState(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_PAUSE_TOKEN"), { actorId, ...parsed.data });
    if (!result.ok) return refusalResponse(result);
    forgetRouter();
    return jsonResponse({ ok: true });
  });
}
