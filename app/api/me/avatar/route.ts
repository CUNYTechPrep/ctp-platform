import { readBodyLimited } from "@/lib/api/body";
import { errorResponse, jsonResponse, sameOriginOrResponse } from "@/lib/api/respond";
import { avatarUrl } from "@/lib/avatars/keys";
import { avatarStoreFromEnv } from "@/lib/avatars/runtime";
import { removeAvatar, uploadAvatar } from "@/lib/avatars/service";
import { AVATAR_MAX_BYTES } from "@/lib/avatars/validate";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

// Room for multipart framing around a file at the limit. Requests far beyond it
// are refused before the body is read.
const MULTIPART_OVERHEAD = 64 * 1024;

// POST /api/me/avatar: multipart form with one "file" field. The type is decided
// by the file's first bytes (lib/avatars/validate.ts), not by its name or type.
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > AVATAR_MAX_BYTES + MULTIPART_OVERHEAD) {
    return errorResponse(413, "too_large", "The image is larger than 2 MB. Choose a smaller image.");
  }

  const store = await avatarStoreFromEnv();
  if (!store) return errorResponse(503, "unavailable", "Avatar storage is not configured.");

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to change your picture.");

    // The body is read with a byte limit before multipart parsing, so an oversized
    // upload is refused without buffering it (Content-Length may be absent or wrong).
    const raw = await readBodyLimited(request, AVATAR_MAX_BYTES + MULTIPART_OVERHEAD);
    if (raw === null) return errorResponse(413, "too_large", "The image is larger than 2 MB. Choose a smaller image.");

    let form: FormData;
    try {
      form = await new Response(raw, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
    } catch {
      return errorResponse(400, "bad_request", "Send the image as a multipart form with a file field.");
    }
    const file = form.get("file");
    if (!(file instanceof File)) return errorResponse(400, "bad_request", "Choose an image to upload.");
    // Second guard: the multipart framing can be small while the file part is large.
    if (file.size > AVATAR_MAX_BYTES) {
      return errorResponse(413, "too_large", "The image is larger than 2 MB. Choose a smaller image.");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await uploadAvatar(db, store, {
      userId: session.user.id,
      size: bytes.byteLength,
      bytes,
      uuid: crypto.randomUUID(),
    });
    if (!result.ok) {
      const code =
        result.status === 413 ? "too_large" : result.status === 415 ? "unsupported_type" : result.status === 409 ? "conflict" : "bad_request";
      return errorResponse(result.status, code, result.message);
    }
    return jsonResponse({ avatarUrl: avatarUrl(result.key) }, 201);
  });
}

// DELETE /api/me/avatar: removes the signed-in user's avatar. Idempotent.
export async function DELETE(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  const store = await avatarStoreFromEnv();
  if (!store) return errorResponse(503, "unavailable", "Avatar storage is not configured.");

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to change your picture.");
    await removeAvatar(db, store, session.user.id);
    return jsonResponse({ ok: true });
  });
}
