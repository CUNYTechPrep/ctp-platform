import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { routerWith } from "@/lib/ai/create-router-key";
import { forgetRouter, refusalResponse } from "@/lib/ai/router-answer";
import { keyStateSchema, setKeyState } from "@/lib/ai/stop-router-key";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";
import { KEY_PERMISSIONS, routerKeyRefusal } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

// POST /api/admin/router-keys/state: staff only. Pauses, resumes or turns off any key of the classroom router.
export async function POST(request: Request) {
  return withPermission(request, KEY_PERMISSIONS, async ({ db, actorId, who }) => {
    const parsed = keyStateSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a key and what to do with it.");
    if (!saysWhy(parsed.data.note, parsed.data.state === "off")) return errorResponse(422, "validation", NOTE_NEEDED);
    const refusal = await routerKeyRefusal(db, who, parsed.data.routerId);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const result = await setKeyState(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_PAUSE_TOKEN"), { actorId, ...parsed.data });
    if (!result.ok) return refusalResponse(result);
    forgetRouter();
    return jsonResponse({ ok: true });
  });
}
