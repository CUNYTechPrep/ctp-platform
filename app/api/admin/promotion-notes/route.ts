import { withManager } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { promotionNoteSchema } from "@/lib/badges/promotion-note";
import { sendNote } from "@/lib/badges/promotion-notes";

export const dynamic = "force-dynamic";

// POST /api/admin/promotion-notes: the staff of a track, and its instructors. Puts a note about a sprint on a fellow's advancement page, or takes it back.
export async function POST(request: Request) {
  return withManager(request, async ({ db, actorId }) => {
    const parsed = promotionNoteSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Write the note, and keep it under 2,000 characters, and the North Star under 240.");
    const result = await sendNote(db, { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true, sentAt: result.sentAt });
  });
}
