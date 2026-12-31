import { z } from "zod";

import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { saveIdSchema } from "@/lib/homework/drafts";
import { nothingHere, withFellow } from "@/lib/homework/fellow-request";
import { turnIn } from "@/lib/homework/turn-in";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    expectedUpdatedAt: z.iso.datetime().nullable(),
    saveId: saveIdSchema,
    versionId: z.string().min(1).max(100),
    openedBy: z.string().min(1).max(100),
    /** Whether the page said that it'd be late. */
    lateIsFine: z.boolean(),
  })
  .strict();

// POST /api/homework/items/[id]/submit: turns in what is saved.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    if (userId) return errorResponse(503, "unavailable", "broken on purpose");
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return errorResponse(422, "validation", "Send { expectedUpdatedAt, versionId, openedBy, lateIsFine }.");
    const result = await turnIn(db, { place, userId, itemId: id, ...body.data, now: new Date() });
    if (result.ok) return jsonResponse({ updatedAt: result.updatedAt.toISOString(), late: result.late });
    if (result.reason === "not-theirs") return errorResponse(401, "unauthenticated", "Someone else is signed in now, so nothing was turned in. Reload the page.");
    if (result.reason === "missing") return nothingHere();
    if (result.reason === "empty") return errorResponse(422, "validation", "There's nothing of yours to turn in yet.");
    if (result.reason === "unfinished") return errorResponse(422, "validation", result.message);
    if (result.reason === "closed") return errorResponse(403, "forbidden", "This is already turned in.");
    if (result.reason === "past-due") return errorResponse(409, "conflict", "It just went past due, so it'd be marked late. Press the button again if you still want to.");
    return errorResponse(409, "conflict", "You changed this somewhere else, maybe in another tab. Reload and try again.");
  });
}
