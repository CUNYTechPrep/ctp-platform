import { errorResponse } from "@/lib/api/respond";
import { readAvatar } from "@/lib/avatars/service";
import { avatarStoreFromEnv } from "@/lib/avatars/runtime";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

// GET /api/avatars/<key>: streams an avatar from R2 if the viewer may see the
// profile it belongs to. Hidden, unknown and missing avatars all answer 404, so
// the response does not reveal that a hidden profile exists.
//
// Caching: "private, max-age=0, must-revalidate" with the object's ETag. The
// browser revalidates on every use, so a change of visibility takes effect at
// once. A revalidation with a matching If-None-Match answers 304 with no body
// (see docs/adr/2026-12-19-avatars-served-through-the-worker.md).
export async function GET(request: Request, context: { params: Promise<{ key: string[] }> | { key: string[] } }) {
  const { key } = await context.params;
  const objectKey = key.join("/");
  const notFound = () =>
    new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });

  const store = await avatarStoreFromEnv();
  if (!store) return errorResponse(503, "unavailable", "Avatar storage is not configured.");

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    const viewer = session ? { userId: session.user.id, roles: session.user.roles } : null;
    const object = await readAvatar(db, store, objectKey, viewer);
    if (!object) return notFound();

    const headers = new Headers({
      "Content-Type": object.contentType,
      "Content-Length": String(object.size),
      "Cache-Control": "private, max-age=0, must-revalidate",
      ETag: object.etag,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    if (request.headers.get("if-none-match") === object.etag) {
      if (object.body instanceof ReadableStream) await object.body.cancel();
      return new Response(null, { status: 304, headers });
    }
    return new Response(object.body, { status: 200, headers });
  });
}
