import { withPermission } from "@/lib/admin/staff-request";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { linkKey, linkKeySchema, sharedRefusal } from "@/lib/ai/router-keys";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { KEY_PERMISSIONS, newHolderRefusal, routerKeyRefusal } from "@/lib/admin/scope";
import { teamRefusal } from "@/lib/teams/service";

export const dynamic = "force-dynamic";

// POST /api/admin/router-keys: staff only. Says which person or team owns a key, by the router's id for it.
export async function POST(request: Request) {
  return withPermission(request, KEY_PERMISSIONS, async ({ db, actorId, who }) => {
    const parsed = linkKeySchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a key, and a person or a team.");
    // Both the one who has it now and the one who gets it.
    const refusal = (await routerKeyRefusal(db, who, parsed.data.routerId)) ?? (parsed.data.userId === null ? null : await newHolderRefusal(db, who, parsed.data)) ?? (parsed.data.team ? await teamRefusal(db, who, parsed.data.team.id) : null);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const shared = await sharedRefusal(db, parsed.data, getCodeUse);
    if (shared) return errorResponse(409, "conflict", shared);
    const result = await linkKey(db, { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true });
  });
}
