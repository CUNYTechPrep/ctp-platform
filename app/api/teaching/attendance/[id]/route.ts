import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { changeSchema } from "@/lib/attendance/marks";
import { changeClass } from "@/lib/attendance/service";
import { withReviewer } from "@/lib/homework/reviewer-request";

export const dynamic = "force-dynamic";

const CODES = { 404: "not_found", 409: "conflict" } as const;

// POST /api/teaching/attendance/[id]: the section's TA or an instructor marks someone, or confirms the class. It answers with the class as it is now.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withReviewer(request, async ({ db, viewer }) => {
    const change = changeSchema.safeParse(await readJson(request));
    if (!change.success) return errorResponse(422, "validation", "That can't be saved. Reload the page and try again.");
    const result = await changeClass(db, viewer, id, change.data, new Date());
    return result.ok ? jsonResponse({ sheet: result.sheet }) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
