import { errorResponse, fieldErrorsFrom, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { gitHubAccounts } from "@/lib/auth/github-account";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { createInvitation } from "@/lib/invitations/service";
import { invitationSchema } from "@/lib/invitations/schema";
import { canAny, mayGiveRole, NOT_THEIRS, PEOPLE_PERMISSIONS } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

// POST /api/admin/invitations: staff only. Validates with the same schema as the
// form, looks up the GitHub login, then creates the invitation and its audit row.
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  return withAuth(async (auth, db, { config }) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to continue.");
    if (!canAny(session.user, PEOPLE_PERMISSIONS)) return errorResponse(403, "forbidden", "Only CTP staff can create invitations.");

    const parsed = invitationSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return errorResponse(422, "validation", "Check the highlighted fields.", fieldErrorsFrom(parsed.error));
    }

    if (!mayGiveRole(session.user, parsed.data.role)) return errorResponse(403, "forbidden", NOT_THEIRS);

    const result = await createInvitation(db, { actorId: session.user.id, values: parsed.data, now: new Date(), findGitHub: gitHubAccounts(config.github) });
    if (!result.ok) {
      if (result.account) return jsonResponse({ error: "has_account", message: result.message, account: result.account }, 409);
      return errorResponse(result.status, "validation", result.message, result.field ? { [result.field]: result.message } : result.errors ? { email: result.message } : undefined);
    }
    return jsonResponse({ invitation: { id: result.invitation.id, status: result.invitation.status }, warnings: result.warnings, gitHub: result.gitHub }, 201);
  });
}
