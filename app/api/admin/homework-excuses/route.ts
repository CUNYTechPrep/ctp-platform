import { withManager } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { excuseOldWork, lateJoinerSchema } from "@/lib/homework/late-joiner";

export const dynamic = "force-dynamic";

// POST /api/admin/homework-excuses: the staff of a track, and its instructors. Excuses a fellow who joined late from everything before that week, or takes it back.
export async function POST(request: Request) {
  return withManager(request, async ({ db, actorId }) => {
    const parsed = lateJoinerSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick the week they joined.");
    const result = await excuseOldWork(db, { actorId, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true, count: result.count });
  });
}
