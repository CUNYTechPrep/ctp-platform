import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { withReviewer } from "@/lib/homework/reviewer-request";
import { dateSchema, setDates } from "@/lib/homework/schedule";

export const dynamic = "force-dynamic";

// PUT /api/admin/homework/dates: when a week or one item goes out in some sections.
// Only an instructor of those sections. setDates checks that, and a 404 is all anyone else gets.
export async function PUT(request: Request) {
  return withReviewer(request, async ({ db, viewer }) => {
    const parsed = dateSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick the sections and a time.");
    const result = await setDates(db, viewer, parsed.data);
    if (result.ok) return jsonResponse({ ok: true });
    return errorResponse(result.status, result.status === 404 ? "not_found" : result.status === 409 ? "conflict" : "validation", result.message);
  });
}
