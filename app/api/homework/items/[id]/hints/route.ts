import { jsonResponse } from "@/lib/api/respond";
import { nothingHere, withFellow } from "@/lib/homework/fellow-request";
import { nextHint } from "@/lib/homework/hints";

export const dynamic = "force-dynamic";

// POST /api/homework/items/[id]/hints: the next hint on this problem, or why
// there isn't one yet. The server picks which one, so nobody can skip ahead.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withFellow(request, async ({ db, userId, place }) => {
    const state = await nextHint(db, { place, userId, itemId: id, now: new Date(), ask: true });
    return state ? jsonResponse(state) : nothingHere();
  });
}
