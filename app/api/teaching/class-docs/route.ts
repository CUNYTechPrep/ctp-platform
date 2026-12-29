import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { notReady, saveSchema } from "@/lib/class-docs/parts";
import { saveText } from "@/lib/class-docs/service";
import { withReviewer } from "@/lib/homework/reviewer-request";

export const dynamic = "force-dynamic";

// POST /api/teaching/class-docs: an instructor saves a week of the syllabus or a page of the class docs. When somebody else saved it
// since the page was opened, it answers 409 with theirs, and saves nothing.
export async function POST(request: Request) {
  return withReviewer(request, async ({ db, viewer }) => {
    const input = saveSchema.safeParse(await readJson(request));
    if (!input.success) return errorResponse(422, "validation", "That can't be saved. One of the boxes may have too much in it.");
    const problem = notReady(input.data.part.kind, input.data.words);
    if (problem) return errorResponse(422, "validation", problem.message, { [problem.field]: problem.message });
    const result = await saveText(db, viewer, input.data);
    if (result.ok) return jsonResponse({ saved: result.saved });
    if (result.status === 404) return errorResponse(404, "not_found", "There's nothing of yours to write here.");
    return jsonResponse({ error: "conflict", message: "Somebody else saved this in the meantime.", saved: result.saved }, 409);
  });
}
