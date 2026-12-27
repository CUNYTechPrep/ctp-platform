import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { badgeRefusal } from "@/lib/admin/managers";
import { withManager } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { badgeChangeSchema } from "@/lib/badges/badges";
import { changeBadge } from "@/lib/badges/service";

export const dynamic = "force-dynamic";

// POST /api/admin/badges: the staff of a track, and its instructors. Gives one badge or takes one away.
export async function POST(request: Request) {
  return withManager(request, async ({ db, actorId, manager }) => {
    const parsed = badgeChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a badge to give or take away.");
    if (!saysWhy(parsed.data.note, parsed.data.change.kind === "LEVEL")) return errorResponse(422, "validation", NOTE_NEEDED);
    const refusal = await badgeRefusal(db, manager, parsed.data.userId);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const result = await changeBadge(db, { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true });
  });
}
