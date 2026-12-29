import { z } from "zod";

import { auditNoteSchema, NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { resetAuthenticator } from "@/lib/auth/authenticator";

export const dynamic = "force-dynamic";

const schema = z.object({ userId: z.string().min(1).max(64), note: auditNoteSchema }).strict();

// POST /api/admin/people/authenticator: Admins only. Takes away someone's authenticator app, so they connect one again.
export async function POST(request: Request) {
  return withPermission(request, "staff.manage", async ({ db, actorId }) => {
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick whose authenticator app to reset.");
    if (!saysWhy(parsed.data.note)) return errorResponse(422, "validation", NOTE_NEEDED);
    const result = await resetAuthenticator(db, { actorId, ...parsed.data });
    return result.ok ? jsonResponse(result) : errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
  });
}
