import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { MAX_STANDUP, standupSchema } from "@/lib/standup/notes";
import { saveStandup } from "@/lib/standup/service";

export const dynamic = "force-dynamic";

// PUT /api/me/standup: saves the standup note of someone on the signed-in person's own team, for one week.
export async function PUT(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to write standup notes for your team.");
    const parsed = standupSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", `Each box can have up to ${MAX_STANDUP} characters.`);
    const result = await saveStandup(db, { actorId: session.user.id, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, result.status === 404 ? "not_found" : "conflict", result.message);
    return jsonResponse({ ok: true });
  });
}
