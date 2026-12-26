import { z } from "zod";

import { getRouter } from "@/lib/ai/classroom-router";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { nothingHere, withFellow } from "@/lib/homework/fellow-request";
import { nextHint } from "@/lib/homework/hints";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ openedBy: z.string().min(1).max(100), toClaude: z.boolean() }).strict();

// POST /api/homework/items/[id]/hints: the next hint on this problem, or why
// there isn't one yet. The server picks which one, so nobody can skip ahead.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const body = bodySchema.safeParse(await readJson(request));
    if (!body.success) return errorResponse(422, "validation", "Send { openedBy, toClaude }.");
    if (body.data.openedBy !== userId) return errorResponse(401, "unauthenticated", "Someone else is signed in now. Reload the page.");
    // A page from before Claude was set up never said that their work goes there, so it gets the written hint.
    const router = body.data.toClaude ? await getRouter(userId) : null;
    const state = await nextHint(db, { place, userId, itemId: id, now: new Date(), ask: true, router });
    return state ? jsonResponse(state) : nothingHere();
  });
}
