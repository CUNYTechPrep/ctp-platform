import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { feedbackSchema } from "@/lib/badges/evidence";
import { giveFeedbackAsReviewer } from "@/lib/badges/feedback";
import { nothingHere } from "@/lib/homework/fellow-request";
import { withReviewer } from "@/lib/homework/reviewer-request";

export const dynamic = "force-dynamic";

const bodySchema = feedbackSchema.omit({ submissionId: true });

// POST /api/homework/submissions/[id]/feedback: a TA of the fellow's section, or an instructor. Accepts one part of a weekly entry, or says what's missing.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withReviewer(request, async ({ db, viewer }) => {
    const parsed = bodySchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a part of an entry, and keep the note short.");
    const result = await giveFeedbackAsReviewer(db, viewer, { submissionId: id, ...parsed.data });
    if (result.ok) return jsonResponse({ ok: true });
    return result.status === 404 ? nothingHere() : errorResponse(result.status, "conflict", result.message);
  });
}
