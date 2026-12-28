import { z } from "zod";

import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { canPublish, loadHomeworkViewer } from "@/lib/homework/access";
import { nothingHere } from "@/lib/homework/fellow-request";
import { closeQuiz } from "@/lib/homework/quiz";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ sectionId: z.string().min(1).max(100) }).strict();

// POST /api/admin/homework/quizzes/[id]/close: ends a quiz in one section, for an instructor of its track. `id` is the homework's.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  const { id } = await params;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to close a quiz.");
    const [viewer, item] = await Promise.all([loadHomeworkViewer(db, session.user), db.homeworkItem.findFirst({ where: { id, quiz: true }, select: { semesterId: true, track: true } })]);
    if (!item || !canPublish(viewer, item)) return nothingHere();
    const asked = bodySchema.safeParse(await readJson(request));
    if (!asked.success) return errorResponse(422, "validation", "Pick a section.");
    const result = await closeQuiz(db, viewer, { itemId: id, sectionId: asked.data.sectionId });
    return result.ok ? jsonResponse({ closed: true }) : errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
  });
}
