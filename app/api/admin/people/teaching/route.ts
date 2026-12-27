import { withPermission } from "@/lib/admin/staff-request";
import { changeTeaching, teachingChangeSchema } from "@/lib/admin/teaching";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict" } as const;

// POST /api/admin/people/teaching: staff only. Sets the tracks someone is an instructor or a TA of.
// lib/admin/teaching-change.ts says who can do that for which track.
export async function POST(request: Request) {
  return withPermission(request, "admin.open", async ({ db, actorId }) => {
    const parsed = teachingChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick the tracks again.");
    const result = await changeTeaching(db, { actorId, ...parsed.data });
    return result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
