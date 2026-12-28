import { z } from "zod";

import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { canPublish, loadHomeworkViewer } from "@/lib/homework/access";
import { nothingHere } from "@/lib/homework/fellow-request";
import { publishVersion } from "@/lib/homework/publish";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ sectionIds: z.array(z.string().min(1).max(100)).min(1).max(20).optional() }).strict();

// POST /api/admin/homework/versions/[id]/publish: shows a draft to fellows.
// Only an instructor of that cohort, signed in. The import token can't do it.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  const { id } = await params;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to publish homework.");
    const [viewer, version] = await Promise.all([loadHomeworkViewer(db, session.user), db.homeworkVersion.findUnique({ where: { id }, select: { item: { select: { semesterId: true, track: true } } } })]);
    if (!version || !canPublish(viewer, version.item)) return nothingHere();
    // Without a list it's for all of them.
    const asked = bodySchema.safeParse((await readJson(request)) ?? {});
    if (!asked.success) return errorResponse(422, "validation", "Pick the sections.");
    const result = await publishVersion(db, id, session.user.id, asked.data);
    if (result === "newer") return errorResponse(409, "conflict", "A newer version is already out, so this one stays a draft.");
    if (result === "newer-draft") return errorResponse(409, "conflict", "A newer draft was imported since, and it may be for other fellows or open at another time. Look at that one and publish it instead.");
    if (result === "drawn-differently") return errorResponse(409, "conflict", "Fellows answer the version that's out in another way, with or without drawing. This one can't take its place. Import it as a new problem.");
    if (result === "opens-after") return errorResponse(409, "conflict", "This one opens after another one that isn't out there yet. Publish that one first.");
    if (result === "pick-sections") return errorResponse(422, "validation", "Pick the sections to open this quiz in.");
    if (result === "quiz-closed") return errorResponse(409, "conflict", "This quiz is closed there, so it can't open again.");
    return result === "missing" ? nothingHere() : jsonResponse({ published: true, already: result === "already" });
  });
}
