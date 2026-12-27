import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { mailerFor } from "@/lib/auth/create-auth";
import { EMAIL_BATCH_MAX, emailInvitationsSchema } from "@/lib/invitations/schema";
import { emailInvitations } from "@/lib/invitations/send";

export const dynamic = "force-dynamic";

// POST /api/admin/invitations/email: staff only. Emails the chosen invitations,
// a few at a time. The page sends the rest in further requests.
export async function POST(request: Request) {
  return withPermission(request, "people.invite", async ({ db, actorId, config, kv }) => {
    const parsed = emailInvitationsSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", `Send { ids } with 1 to ${EMAIL_BATCH_MAX} invitations.`);
    return jsonResponse(await emailInvitations(db, { actorId, ids: parsed.data.ids, mailer: mailerFor(config, kv), config, now: new Date() }));
  });
}
