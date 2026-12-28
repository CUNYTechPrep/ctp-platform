import { withManager } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { feedbackSchema } from "@/lib/badges/evidence";
import { giveFeedback } from "@/lib/badges/feedback";

export const dynamic = "force-dynamic";

// POST /api/admin/evidence: the staff of a track, and its instructors. Accepts one part of a fellow's weekly entry, or says what's missing.
export async function POST(request: Request) {
  return withManager(request, async ({ db, actorId }) => {
    const parsed = feedbackSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a part of an entry, and keep the note short.");
    const result = await giveFeedback(db, { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true });
  });
}
