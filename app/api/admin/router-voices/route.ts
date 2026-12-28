import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { routerWith } from "@/lib/ai/create-router-key";
import { saveResponse } from "@/lib/ai/router-answer";
import { saveRouterVoices, voicesSchema } from "@/lib/ai/router-voices";
import { errorResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// PUT /api/admin/router-voices: Admins only. Sets the voices that apps can speak with, and the default.
export async function PUT(request: Request) {
  return withPermission(request, "router.voices", async ({ db, actorId }) => {
    const parsed = voicesSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Every voice needs a name of its own and an ElevenLabs id, and one of them is the default.");
    if (!saysWhy(parsed.data.note)) return errorResponse(422, "validation", NOTE_NEEDED);
    return saveResponse(await saveRouterVoices(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_VOICES_TOKEN"), { actorId, ...parsed.data }));
  });
}
