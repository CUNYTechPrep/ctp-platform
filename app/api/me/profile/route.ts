import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { errorResponse, fieldErrorsFrom, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { recordEventSafely } from "@/lib/events/record";
import { saveProfile } from "@/lib/profiles/service";
import { profileSaveSchema } from "@/lib/profiles/validation";

export const dynamic = "force-dynamic";

// PUT /api/me/profile: saves the signed-in user's own profile. The body is
// parsed with the same schema the editor uses; the server never trusts the client.
export async function PUT(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to edit your profile.");

    const parsed = profileSaveSchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return errorResponse(422, "validation", "Check the highlighted fields.", fieldErrorsFrom(parsed.error));
    }
    const { expectedUpdatedAt, ...values } = parsed.data;

    const result = await saveProfile(db, {
      userId: session.user.id,
      values,
      expectedUpdatedAt: new Date(expectedUpdatedAt),
    });
    if (!result.ok) {
      if (result.reason === "stale") return errorResponse(409, "conflict", result.message);
      return errorResponse(422, "validation", result.message, { [result.field]: result.message });
    }
    await recordEventSafely(db, "core.profile.updated", {
      actorId: session.user.id,
      subjectId: result.profile.id,
      properties: {
        visibility: result.profile.visibility,
        skillCount: result.profile.skills.length,
        hasBio: Boolean(result.profile.bio),
        hasLinkedin: Boolean(result.profile.linkedinUrl),
      },
    });
    return jsonResponse({ profile: { slug: result.profile.slug, updatedAt: result.profile.updatedAt.toISOString() } });
  });
}
