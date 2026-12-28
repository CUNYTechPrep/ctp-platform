import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { rolePickSchema } from "@/lib/team-badges/role-pick";
import { pickRole } from "@/lib/team-badges/roles";

export const dynamic = "force-dynamic";

// PUT /api/me/team-roles: says who on the signed-in person's own team has a role in one sprint.
export async function PUT(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to pick roles for your team.");
    const parsed = rolePickSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a role, a sprint and someone on your team.");
    const result = await pickRole(db, { actorId: session.user.id, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true });
  });
}
