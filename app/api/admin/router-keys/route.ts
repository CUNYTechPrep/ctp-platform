import { withPermission } from "@/lib/admin/staff-request";
import { linkKey, linkKeySchema } from "@/lib/ai/router-keys";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";

export const dynamic = "force-dynamic";

// POST /api/admin/router-keys: staff only. Says who uses a key, by the router's id for it.
export async function POST(request: Request) {
  return withPermission(request, "keys.manage", async ({ db, actorId }) => {
    const parsed = linkKeySchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a key and a fellow.");
    const result = await linkKey(db, { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true });
  });
}
