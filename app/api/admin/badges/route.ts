import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { badgeChangeSchema } from "@/lib/badges/badges";
import { changeBadge } from "@/lib/badges/service";

export const dynamic = "force-dynamic";

// POST /api/admin/badges: staff only. Gives one badge or takes one away.
export async function POST(request: Request) {
  return withPermission(request, "badges.give", async ({ db, actorId }) => {
    const parsed = badgeChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a badge to give or take away.");
    const result = await changeBadge(db, { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true });
  });
}
