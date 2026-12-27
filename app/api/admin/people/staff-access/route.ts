import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { changeStaffAccess, staffAccessSchema } from "@/lib/admin/staff-service";
import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict" } as const;

// POST /api/admin/people/staff-access: staff only. Sets someone's staff roles and single permissions.
// Everyone on staff can give up their own, and lib/admin/staff-access.ts says who can do more.
export async function POST(request: Request) {
  return withPermission(request, "admin.open", async ({ db, actorId }) => {
    const parsed = staffAccessSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick the staff roles again.");
    if (!saysWhy(parsed.data.note)) return errorResponse(422, "validation", NOTE_NEEDED);
    const result = await changeStaffAccess(db, { actorId, ...parsed.data });
    return result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
