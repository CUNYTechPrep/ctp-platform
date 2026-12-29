import { askTicket, ticketSchema } from "@/lib/ai/brought-backends";
import { ownerRequest } from "@/lib/ai/owner-request";
import { refusalResponse } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";

export const dynamic = "force-dynamic";

// POST /api/partner/backends/key: lets an EPL partner's browser send one AI key to the router, for a new backend or in place
// of the key of one they have. The key itself never comes here, and a request that has one is refused.
export async function POST(request: Request) {
  return ownerRequest(request, async ({ db, ownerId, router }) => {
    const parsed = ticketSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", parsed.error.issues[0]?.path.length ? parsed.error.issues[0].message : "Give it a name and a short name.");
    const result = await askTicket(db, router, { ownerId, asked: parsed.data });
    return result.ok ? jsonResponse({ ticket: result.ticket, upload: result.upload }, 201) : refusalResponse(result);
  });
}
