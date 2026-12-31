import { errorResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { loadDataFile } from "@/lib/homework/data-files";
import { nothingHere } from "@/lib/homework/fellow-request";
import { NOTEBOOK } from "@/lib/homework/notebook";

export const dynamic = "force-dynamic";

// GET /api/homework/items/[id]/data/[name]: a dataset of a problem or its notebook, as a download. `version` is for an instructor's preview, and `section` for staff who look after more than one.
export async function GET(request: Request, { params }: { params: Promise<{ id: string; name: string }> }) {
  const { id, name } = await params;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to download this.");
    const viewer = await loadHomeworkViewer(db, session.user);
    const { searchParams } = new URL(request.url);
    const found = await loadDataFile(db, viewer, { itemId: id, name, versionId: searchParams.get("version"), section: searchParams.get("section"), now: new Date() });
    if (!found) return nothingHere();
    // Always a download and never a page, whatever is in it. The import only lets plain names through.
    return new Response(found.content, { headers: { "content-type": name === NOTEBOOK ? "application/x-ipynb+json" : "text/plain; charset=utf-8", "content-disposition": `attachment; filename="${encodeURIComponent(found.saveAs)}"`, "x-content-type-options": "nosniff", "cache-control": "private, no-store" } });
  });
}
