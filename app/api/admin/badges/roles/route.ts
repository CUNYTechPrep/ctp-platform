import { badgeRefusal } from "@/lib/admin/managers";
import { withManager } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { decideRoleBadge, roleDecisionSchema } from "@/lib/team-badges/role-decision";

export const dynamic = "force-dynamic";

const CODES = { 404: "not_found", 409: "conflict", 422: "validation" } as const;

// POST /api/admin/badges/roles: the staff of a track, and its instructors. Gives the badge for a role in one sprint, or says that the sprint doesn't give it.
export async function POST(request: Request) {
  return withManager(request, async ({ db, actorId, manager }) => {
    const parsed = roleDecisionSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a role and a sprint.");
    const refusal = await badgeRefusal(db, manager, parsed.data.userId);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const result = await decideRoleBadge(db, { ...parsed.data, actorId, manager }, new Date());
    return result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
