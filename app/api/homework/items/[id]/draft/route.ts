import { readBodyLimited } from "@/lib/api/body";
import { errorResponse, fieldErrorsFrom, jsonResponse } from "@/lib/api/respond";
import { draftSchema, saveDraft } from "@/lib/homework/drafts";
import { nothingHere, withFellow } from "@/lib/homework/fellow-request";

export const dynamic = "force-dynamic";

const MAX_BYTES = 600_000;
const TOO_LONG = "That's too long to save. Shorten it and it'll save again.";
const OUT_OF_DATE = "This exercise can't be answered that way. Copy your work and reload the page.";

// PUT /api/homework/items/[id]/draft: saves a fellow's own work. The page calls
// it a second after they stop typing. A tab that is behind gets a 409.
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const bytes = await readBodyLimited(request, MAX_BYTES);
    if (!bytes) return errorResponse(413, "too_large", TOO_LONG);
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return errorResponse(400, "bad_request", "The body isn't JSON.");
    }
    const input = draftSchema.safeParse(json, {
      // The fellow reads this under their work. Only for the rules without words of their own.
      error: (issue) => (issue.code === "too_big" ? TOO_LONG : OUT_OF_DATE),
    });
    if (!input.success) return errorResponse(422, "validation", input.error.issues[0]!.message, fieldErrorsFrom(input.error));

    const result = await saveDraft(db, { place, userId, itemId: id, input: input.data, now: new Date() });
    if (result.ok) return jsonResponse({ updatedAt: result.updatedAt.toISOString() });
    if (result.reason === "not-theirs") return errorResponse(401, "unauthenticated", "Someone else is signed in now, so this wasn't saved. Reload the page.");
    if (result.reason === "missing") return nothingHere();
    if (result.reason === "wrong-kind") return errorResponse(422, "validation", OUT_OF_DATE);
    if (result.reason === "not-a-pull") return errorResponse(422, "validation", result.message);
    if (result.reason === "closed") return errorResponse(403, "forbidden", "This is turned in and past due, so it can't change anymore.");
    return errorResponse(409, "conflict", "You changed this somewhere else, maybe in another tab.");
  });
}
