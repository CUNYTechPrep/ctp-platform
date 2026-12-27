import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { badgeChangeSchema } from "@/lib/badges/badges";
import { changeBadge } from "@/lib/badges/service";
import { badgeRefusal, TRACK_FELLOWS } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

// POST /api/admin/badges: staff only. Gives one badge or takes one away.
export async function POST(request: Request) {
  return withPermission(request, TRACK_FELLOWS, async ({ db, actorId, who }) => {
    const parsed = badgeChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a badge to give or take away.");
    const refusal = await badgeRefusal(db, who, parsed.data.userId);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const result = await changeBadge(db, { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true });
  });
}
