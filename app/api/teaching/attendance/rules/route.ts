import { z } from "zod";

import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { rulesSchema } from "@/lib/attendance/marks";
import { saveRules } from "@/lib/attendance/service";
import { withReviewer } from "@/lib/homework/reviewer-request";

export const dynamic = "force-dynamic";

const schema = rulesSchema.extend({ sectionId: z.string().min(1).max(64) }).strict();

// POST /api/teaching/attendance/rules: an instructor says when someone is late and when a camera counts as off, for one section.
export async function POST(request: Request) {
  return withReviewer(request, async ({ db, viewer }) => {
    const wanted = schema.safeParse(await readJson(request));
    if (!wanted.success) return errorResponse(422, "validation", "Type 0 to 60 minutes, and 0 to 100 percent.");
    const { sectionId, ...rules } = wanted.data;
    return (await saveRules(db, viewer, sectionId, rules)) ? jsonResponse({ ok: true }) : errorResponse(404, "not_found", "There's no such section, or it isn't yours to change.");
  });
}
