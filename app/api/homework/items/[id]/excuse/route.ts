import { z } from "zod";

import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { MAX_REASON_CHARS } from "@/lib/homework/excuse-state";
import { askToBeExcused, takeBackExcuse } from "@/lib/homework/excuses";
import { nothingHere, withFellow } from "@/lib/homework/fellow-request";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    openedBy: z.string().min(1).max(100),
    /** Null takes the request back. */
    reason: z.string().trim().min(1).max(MAX_REASON_CHARS).nullable(),
  })
  .strict();

// POST /api/homework/items/[id]/excuse: asks to be excused, or takes that back.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return errorResponse(422, "validation", `Write a reason of up to ${MAX_REASON_CHARS} characters.`);
    const { openedBy, reason } = body.data;
    if (openedBy !== userId) return errorResponse(401, "unauthenticated", "Someone else is signed in now. Reload the page.");
    if (reason === null) {
      const result = await takeBackExcuse(db, { userId, itemId: id });
      if (result === "declined") return errorResponse(409, "conflict", "Your request was answered already, so there's nothing to take back.");
      if (result === "approved") return errorResponse(409, "conflict", "You're already excused from this one, so there's nothing to take back.");
      return jsonResponse({ asked: false });
    }
    const result = await askToBeExcused(db, { place, userId, itemId: id }, reason, new Date());
    if (result === "missing") return nothingHere();
    if (result === "turned-in") return errorResponse(409, "conflict", "This is already turned in.");
    if (result === "optional") return errorResponse(409, "conflict", "This one is optional for you, so there's nothing to be excused from.");
    return jsonResponse({ asked: true });
  });
}
