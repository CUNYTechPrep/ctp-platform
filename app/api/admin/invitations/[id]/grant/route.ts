import { INVITE_PERMISSIONS } from "@/lib/admin/scope";
import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { changeGrant, grantChangeSchema } from "@/lib/invitations/grant";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict" } as const;

// POST /api/admin/invitations/[id]/grant: staff only. Changes the staff roles, permissions and tracks an open invitation gives.
export async function POST(request: Request, context: { params: Promise<{ id: string }> | { id: string } }) {
  const { id } = await context.params;
  return withPermission(request, INVITE_PERMISSIONS, async ({ db, actorId }) => {
    const parsed = grantChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick what it gives again.");
    const result = await changeGrant(db, { actorId, invitationId: id, ...parsed.data, now: new Date() });
    return result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
