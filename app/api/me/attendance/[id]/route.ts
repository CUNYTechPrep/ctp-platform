import { z } from "zod";

import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { askAboutClass } from "@/lib/attendance/service";
import { MAX_REASON_CHARS } from "@/lib/homework/excuse-state";
import { withFellow } from "@/lib/homework/fellow-request";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    openedBy: z.string().min(1).max(100),
    /** Null takes the request back. */
    reason: z.string().trim().min(1).max(MAX_REASON_CHARS).nullable(),
  })
  .strict();

// POST /api/me/attendance/[id]: a fellow asks afterwards to be excused from a class, or takes that back.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return errorResponse(422, "validation", `Write a reason of up to ${MAX_REASON_CHARS} characters.`);
    const { openedBy, reason } = body.data;
    if (openedBy !== userId) return errorResponse(401, "unauthenticated", "Someone else is signed in now. Reload the page.");
    const result = await askAboutClass(db, { userId, place }, id, reason, new Date());
    if (result === "missing") return errorResponse(404, "not_found", "You have no mark in this class.");
    if (result === "settled") return errorResponse(409, "conflict", "This doesn't count against you anymore. Reload the page.");
    return jsonResponse({ asked: result === "asked" });
  });
}
