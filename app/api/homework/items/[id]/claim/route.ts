import { errorResponse, fieldErrorsFrom, jsonResponse, readJson } from "@/lib/api/respond";
import { nothingHere, withFellow } from "@/lib/homework/fellow-request";
import { sendClaim, sendClaimSchema } from "@/lib/homework/send-claim";

export const dynamic = "force-dynamic";

const TOO_LONG = "That's too long to send. Shorten it and try again.";
const OUT_OF_DATE = "This part can't be sent that way. Copy your words and reload the page.";

// POST /api/homework/items/[id]/claim: sends one part of a weekly entry again, after a "not yet".
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const input = sendClaimSchema.safeParse(await readJson(request), {
      // The fellow reads this under their words. Only for the rules without words of their own.
      error: (issue) => (issue.code === "too_big" ? TOO_LONG : OUT_OF_DATE),
    });
    if (!input.success) return errorResponse(422, "validation", input.error.issues[0]!.message, fieldErrorsFrom(input.error));

    const result = await sendClaim(db, { place, userId, itemId: id, input: input.data, now: new Date() });
    if (result.ok) return jsonResponse({ updatedAt: result.updatedAt.toISOString() });
    if (result.reason === "not-theirs") return errorResponse(401, "unauthenticated", "Someone else is signed in now, so this wasn't sent. Reload the page.");
    if (result.reason === "missing") return nothingHere();
    if (result.reason === "unfinished") return errorResponse(422, "validation", result.message);
    if (result.reason === "unchanged") return errorResponse(422, "validation", "Nothing changed yet. Read the note, change your claim and send it again.");
    if (result.reason === "moved-up") return errorResponse(403, "forbidden", "You moved up since that answer, so this claim is closed. Make a new one for your next level in this week's entry.");
    if (result.reason === "over") return errorResponse(403, "forbidden", "The semester is over, so this claim is closed and can't be sent again.");
    if (result.reason === "closed") return errorResponse(403, "forbidden", "This claim isn't open. Only one that got “not yet” can be sent again.");
    return errorResponse(409, "conflict", "This claim or its answer changed since you opened the page. Copy your words and reload to see the latest.");
  });
}
