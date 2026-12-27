import { withPermission } from "@/lib/admin/staff-request";
import { ownerSchema, setOwner } from "@/lib/ai/backend-owners";
import { isCheck, saveResponse } from "@/lib/ai/router-answer";
import { backendsRouter } from "@/lib/ai/router-backends";
import { errorResponse, readJson } from "@/lib/api/respond";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

// PUT /api/admin/backend-owners: Admins, and whoever on staff owns the backend. Gives a backend another owner. With
// ?check=1 it only says what would happen.
export async function PUT(request: Request) {
  return withPermission(request, "admin.open", async ({ db, actorId, who }) => {
    const parsed = ownerSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a backend and its new owner.");
    const check = isCheck(request);
    return saveResponse(await setOwner(db, await backendsRouter(), { ...parsed.data, actor: { id: actorId, admin: can(who, "router.accounts") }, check }), check);
  });
}
