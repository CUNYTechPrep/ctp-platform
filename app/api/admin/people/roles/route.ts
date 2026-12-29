import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { changesStaff, roleChangeSchema } from "@/lib/admin/role-change";
import { changeRoles } from "@/lib/admin/roles";
import { withPermission } from "@/lib/admin/staff-request";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { PEOPLE_PERMISSIONS } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

const CODES = { 400: "validation", 403: "forbidden", 404: "not_found", 409: "conflict" } as const;

// POST /api/admin/people/roles: staff only. Sets the roles of one account.
export async function POST(request: Request) {
  return withPermission(request, PEOPLE_PERMISSIONS, async ({ db, actorId }) => {
    const parsed = roleChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", parsed.error.issues[0]?.message ?? "Choose the roles again.");
    if (!saysWhy(parsed.data.note, changesStaff(parsed.data))) return errorResponse(422, "validation", NOTE_NEEDED);
    const result = await changeRoles(db, { actorId, ...parsed.data, source: "admin" });
    // Someone can be no EPL partner anymore.
    if (result.ok) await endPartnerKeys(db, actorId);
    return result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
