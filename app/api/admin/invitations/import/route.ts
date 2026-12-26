import { withStaff } from "@/lib/admin/staff-request";
import { errorResponse, fieldErrorsFrom, jsonResponse, readJson } from "@/lib/api/respond";
import { importInvitations } from "@/lib/invitations/import";
import { importSchema } from "@/lib/invitations/schema";

export const dynamic = "force-dynamic";

// POST /api/admin/invitations/import: staff only. Invites every address from a
// CSV file, which the page has already read. Sends no email.
export async function POST(request: Request) {
  return withStaff(request, async ({ db, actorId }) => {
    const parsed = importSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Check the highlighted fields.", fieldErrorsFrom(parsed.error));
    const result = await importInvitations(db, { actorId, values: parsed.data, now: new Date() });
    if (!result.ok) return errorResponse(400, "validation", result.message);
    const { invited, hasAccount, alreadyInvited } = result;
    return jsonResponse({ invited, hasAccount, alreadyInvited }, 201);
  });
}
