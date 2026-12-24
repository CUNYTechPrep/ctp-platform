import { readBodyLimited } from "@/lib/api/body";
import { errorResponse, fieldErrorsFrom, jsonResponse, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { fellowPlace, loadHomeworkViewer } from "@/lib/homework/access";
import { draftSchema, saveDraft } from "@/lib/homework/drafts";

export const dynamic = "force-dynamic";

const MAX_BYTES = 600_000;

// PUT /api/homework/items/[id]/draft: saves a fellow's own work. The page calls
// it a second after they stop typing. A tab that is behind gets a 409.
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  const { id } = await params;

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to save your work.");
    const place = fellowPlace(await loadHomeworkViewer(db, session.user));
    if (!place) return errorResponse(404, "not_found", "There's no homework here.");

    const bytes = await readBodyLimited(request, MAX_BYTES);
    if (!bytes) return errorResponse(413, "too_large", "That's too long to save.");
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return errorResponse(400, "bad_request", "The body isn't JSON.");
    }
    const input = draftSchema.safeParse(json);
    if (!input.success) return errorResponse(422, "validation", input.error.issues[0]!.message, fieldErrorsFrom(input.error));

    const result = await saveDraft(db, { place, userId: session.user.id, itemId: id, input: input.data, now: new Date() });
    if (result.ok) return jsonResponse({ updatedAt: result.updatedAt.toISOString() });
    if (result.reason === "not-theirs") return errorResponse(401, "unauthenticated", "Someone else is signed in now, so this wasn't saved. Reload the page.");
    if (result.reason === "missing") return errorResponse(404, "not_found", "There's no homework here.");
    if (result.reason === "closed") return errorResponse(403, "forbidden", "This is turned in and past due, so it can't change anymore.");
    return errorResponse(409, "conflict", "You changed this somewhere else, maybe in another tab.");
  });
}
