import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { badgeShownSchema } from "@/lib/badges/badges";
import { setBadgeShown } from "@/lib/badges/service";

export const dynamic = "force-dynamic";

// PUT /api/me/badges: shows one of the signed-in person's own badges on their profile, or
// hides it. Whose badge it is comes from the session, never from the request.
export async function PUT(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to choose which badges your profile shows.");
    const parsed = badgeShownSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick one of your badges.");
    if (!(await setBadgeShown(db, { userId: session.user.id, ...parsed.data }))) return errorResponse(404, "not_found", "You don't have that badge anymore. Reload the page to see the ones you have.");
    return jsonResponse({ ok: true });
  });
}
