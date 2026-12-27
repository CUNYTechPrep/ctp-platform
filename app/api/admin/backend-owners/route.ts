import { withPermission } from "@/lib/admin/staff-request";
import { ownerSchema, setOwner } from "@/lib/ai/backend-owners";
import { backendsRouter } from "@/lib/ai/router-backends";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";

export const dynamic = "force-dynamic";

// POST /api/admin/backend-owners: staff only. Lets an EPL partner see an account they pay for, or stops that.
export async function POST(request: Request) {
  return withPermission(request, "router.accounts", async ({ db, actorId }) => {
    const parsed = ownerSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick an account and an EPL partner.");
    const result = await setOwner(db, await backendsRouter(), { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : result.status === 409 ? "conflict" : "unavailable", result.message);
    return jsonResponse({ ok: true });
  });
}
