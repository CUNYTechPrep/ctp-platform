import { z } from "zod";

import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { answerExcuse } from "@/lib/homework/excuses";
import { nothingHere } from "@/lib/homework/fellow-request";
import { withReviewer } from "@/lib/homework/reviewer-request";

export const dynamic = "force-dynamic";

/** `askedAt` says which request they read, because a fellow can ask again with another reason. */
const bodySchema = z.object({ approve: z.boolean(), askedAt: z.iso.datetime() }).strict();

// POST /api/homework/excuses/[id]: a TA or an instructor says yes or no to a request.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withReviewer(request, async ({ db, viewer }) => {
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return errorResponse(422, "validation", "Send { approve, askedAt }.");
    const { approve, askedAt } = body.data;
    const result = await answerExcuse(db, viewer, id, { approve, askedAt: new Date(askedAt) }, new Date());
    if (result === "changed") return errorResponse(409, "conflict", "They asked again since you opened this. Read the new reason first.");
    return result === "answered" ? jsonResponse({ approved: approve }) : nothingHere();
  });
}
