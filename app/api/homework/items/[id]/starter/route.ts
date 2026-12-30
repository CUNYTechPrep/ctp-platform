import { errorResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { nothingHere } from "@/lib/homework/fellow-request";
import { loadStarterRepo } from "@/lib/homework/starter-repo";

export const dynamic = "force-dynamic";

// GET /api/homework/items/[id]/starter: the starter code of an Interview Prep Task, as the zip that was imported. `version` is for an instructor's preview, and `section` for staff who look after more than one.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to download this.");
    const viewer = await loadHomeworkViewer(db, session.user);
    const { searchParams } = new URL(request.url);
    const found = await loadStarterRepo(db, viewer, { itemId: id, versionId: searchParams.get("version"), section: searchParams.get("section"), now: new Date() });
    if (!found) return nothingHere();
    return new Response(found.content, { headers: { "content-type": "application/zip", "content-length": String(found.content.length), "content-disposition": `attachment; filename="${found.slug}.zip"`, "x-content-type-options": "nosniff", "cache-control": "private, no-store" } });
  });
}
