import { errorResponse, jsonResponse, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { revokeInvitation } from "@/lib/invitations/service";
import { canAny, GRANT, grantRefusal, INVITE_PERMISSIONS } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

// POST /api/admin/invitations/[id]/revoke: staff only. Only pending invitations can be revoked.
export async function POST(request: Request, context: { params: Promise<{ id: string }> | { id: string } }) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  const { id } = await context.params;

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to continue.");
    if (!canAny(session.user, INVITE_PERMISSIONS)) return errorResponse(403, "forbidden", "Only CTP staff can revoke invitations.");

    const invitation = await db.invitation.findUnique({ where: { id }, select: GRANT });
    const notTheirs = invitation && grantRefusal(session.user, invitation);
    if (notTheirs) return errorResponse(403, "forbidden", notTheirs);
    const result = await revokeInvitation(db, { actorId: session.user.id, invitationId: id, now: new Date() });
    if (!result.ok) {
      return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    }
    return jsonResponse({ ok: true });
  });
}
