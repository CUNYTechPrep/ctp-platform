import { z } from "zod";

import { getRouter } from "@/lib/ai/classroom-router";
import { readBodyLimited } from "@/lib/api/body";
import { errorResponse, jsonResponse } from "@/lib/api/respond";
import { describeDrawing, DRAWINGS_A_DAY } from "@/lib/homework/describe-drawing";
import { MAX_DESCRIPTION_CHARS, MAX_EARLIER } from "@/lib/homework/design-limits";
import { DIAGRAM_MAX_BYTES, diagramSchema } from "@/lib/homework/diagram";
import { nothingHere, withFellow } from "@/lib/homework/fellow-request";

export const dynamic = "force-dynamic";

/** JSON can take six bytes for one character. */
const MAX_BYTES = DIAGRAM_MAX_BYTES + MAX_DESCRIPTION_CHARS * 6 * (MAX_EARLIER + 1) + 2_000;
const text = z.string().trim().min(1).max(MAX_DESCRIPTION_CHARS);
const bodySchema = z.object({ openedBy: z.string().min(1).max(100), text, diagram: diagramSchema, earlier: z.array(z.object({ text, used: z.boolean() }).strict()).max(MAX_EARLIER) }).strict();
const OUT = "This can't draw right now. Try again in a minute, or use the forms under your drawing.";

// POST /api/homework/items/[id]/drawing: turns a fellow's description into changes
// to their drawing. It saves nothing in the drawing: the page shows the changes first.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const bytes = await readBodyLimited(request, MAX_BYTES);
    if (!bytes) return errorResponse(413, "too_large", "That's too long. Describe one part at a time.");
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return errorResponse(400, "bad_request", "The body isn't JSON.");
    }
    const body = bodySchema.safeParse(json);
    if (!body.success) return errorResponse(422, "validation", `Send { openedBy, text, diagram, earlier }, with up to ${MAX_DESCRIPTION_CHARS.toLocaleString("en-US")} characters of text.`);
    const { openedBy, ...asked } = body.data;
    if (openedBy !== userId) return errorResponse(401, "unauthenticated", "Someone else is signed in now. Reload the page.");
    const router = await getRouter();
    if (!router) return errorResponse(503, "unavailable", OUT);
    const answer = await describeDrawing(db, { place, userId, itemId: id, now: new Date() }, asked, router);
    if (answer.result === "missing") return nothingHere();
    if (answer.result === "closed") return errorResponse(409, "conflict", "This is turned in and past due, so it can't change anymore.");
    if (answer.result === "limit") return errorResponse(409, "conflict", `That's all ${DRAWINGS_A_DAY} for today. They come back tomorrow, and until then you can use the forms under your drawing.`);
    return answer.result === "ok" ? jsonResponse(answer.drawn) : errorResponse(503, "unavailable", OUT);
  });
}
