import { withManager } from "@/lib/admin/staff-request";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { saveSizes, saveSizesSchema } from "@/lib/pitches/save-teams";

export const dynamic = "force-dynamic";

// POST /api/admin/teams/sizes: the staff of a track, and its instructors. How many people the choices of a section need and take in a draft.
export async function POST(request: Request) {
  return withManager(request, async ({ db, actorId }) => {
    const parsed = saveSizesSchema.safeParse(await readJson(request));
    if (!parsed.success) return wrong(parsed.error);
    return cohortAnswer(await saveSizes(db, { actorId, ...parsed.data }));
  });
}
