import { z } from "zod";

import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRepoSettings } from "@/lib/homework/repo/github";
import { resync } from "@/lib/homework/repo/resync";
import { withReviewer } from "@/lib/homework/reviewer-request";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ semesterId: z.string().min(1).max(64) }).strict();

// POST /api/admin/homework/resync: brings in what changed in a semester's homework repo, as drafts. Only an instructor
// of that semester, and only their own track. resync() checks that, and a 404 is all anyone else gets.
export async function POST(request: Request) {
  return withReviewer(request, async ({ db, viewer }) => {
    const parsed = bodySchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a semester.");
    const settings = await readRepoSettings();
    if (!settings) return errorResponse(404, "not_found", "Resyncing isn't set up here.");
    const result = await resync(db, viewer, parsed.data.semesterId, settings);
    if (result.ok) return jsonResponse(result);
    return errorResponse(result.status, result.status === 404 ? "not_found" : result.status === 409 ? "conflict" : "unavailable", result.message);
  });
}
