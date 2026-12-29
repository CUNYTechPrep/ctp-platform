import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { isCheck, saveResponse } from "@/lib/ai/router-answer";
import { backendsRouter } from "@/lib/ai/router-backends";
import { setStaffFailover, staffFailoverSchema } from "@/lib/ai/staff-failover";
import { errorResponse, readJson } from "@/lib/api/respond";

export const dynamic = "force-dynamic";

// PUT /api/admin/staff-failover: Admins only, not its owner. Lets a staff member's backend go on with one of CTP's when
// it's full, up to a maximum that CTP pays, or stops that. With ?check=1 it only says what would happen.
export async function PUT(request: Request) {
  return withPermission(request, "router.accounts", async ({ db, actorId }) => {
    const parsed = staffFailoverSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a backend, and type the most a month, from $1 to $100,000.");
    const check = isCheck(request);
    if (!saysWhy(parsed.data.note, !check)) return errorResponse(422, "validation", NOTE_NEEDED);
    return saveResponse(await setStaffFailover(db, await backendsRouter(), { ...parsed.data, actorId, check }), check);
  });
}
