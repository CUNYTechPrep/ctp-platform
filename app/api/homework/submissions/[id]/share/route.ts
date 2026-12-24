import { z } from "zod";

import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { nothingHere } from "@/lib/homework/fellow-request";
import { withReviewer } from "@/lib/homework/reviewer-request";
import { flagToShare } from "@/lib/homework/share";
import { MAX_NOTE_CHARS } from "@/lib/homework/share-state";

export const dynamic = "force-dynamic";

/** Null takes the flag off. */
const bodySchema = z.object({ note: z.string().trim().max(MAX_NOTE_CHARS).nullable() }).strict();

// POST /api/homework/submissions/[id]/share: a TA or an instructor flags an answer to share in class.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withReviewer(request, async ({ db, viewer }) => {
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return errorResponse(422, "validation", `A note can have up to ${MAX_NOTE_CHARS} characters.`);
    const result = await flagToShare(db, viewer, id, body.data.note);
    if (result === "missing") return nothingHere();
    if (result === "not-turned-in") return errorResponse(409, "conflict", "This isn't turned in yet.");
    return jsonResponse({ flagged: body.data.note !== null });
  });
}
