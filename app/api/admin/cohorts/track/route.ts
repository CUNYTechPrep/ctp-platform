import { withPermission } from "@/lib/admin/staff-request";
import { TRACK_FELLOWS } from "@/lib/admin/scope";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { trackSchema } from "@/lib/cohorts/cohorts";
import { setTrack } from "@/lib/cohorts/service";

export const dynamic = "force-dynamic";

// POST /api/admin/cohorts/track: the staff of a track. lib/cohorts/service.ts checks which one.
export async function POST(request: Request) {
  return withPermission(request, TRACK_FELLOWS, async ({ db, actorId }) => {
    const parsed = trackSchema.safeParse(await readJson(request));
    return parsed.success ? cohortAnswer(await setTrack(db, { actorId, ...parsed.data })) : wrong(parsed.error);
  });
}
