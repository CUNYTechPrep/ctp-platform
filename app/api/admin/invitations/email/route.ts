import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { mailerFor } from "@/lib/auth/create-auth";
import { EMAIL_BATCH_MAX, emailInvitationsSchema } from "@/lib/invitations/schema";
import { emailInvitations } from "@/lib/invitations/send";
import { GRANT, grantRefusal, INVITE_PERMISSIONS, NOT_THEIRS } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

// POST /api/admin/invitations/email: staff only. Emails the chosen invitations,
// a few at a time. The page sends the rest in further requests.
export async function POST(request: Request) {
  return withPermission(request, INVITE_PERMISSIONS, async ({ db, actorId, who, config, kv }) => {
    const parsed = emailInvitationsSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", `Send { ids } with 1 to ${EMAIL_BATCH_MAX} invitations.`);
    const invited = await db.invitation.findMany({ where: { id: { in: parsed.data.ids } }, select: GRANT });
    if (!invited.every((invitation) => grantRefusal(who, invitation) === null)) return errorResponse(403, "forbidden", NOT_THEIRS);
    return jsonResponse(await emailInvitations(db, { actorId, ids: parsed.data.ids, mailer: mailerFor(config, kv), config, now: new Date() }));
  });
}
