import { TRACK_FELLOWS } from "@/lib/admin/scope";
import { withPermission } from "@/lib/admin/staff-request";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { sharedProjectSchema } from "@/lib/teams/shared";
import { saveSharedProject } from "@/lib/teams/shared-projects";

export const dynamic = "force-dynamic";

// POST /api/admin/teams/shared: the staff of a track. Connects teams that build one project or review each other's, or changes which ones. lib/teams/shared-projects.ts checks the track of each.
export async function POST(request: Request) {
  return withPermission(request, TRACK_FELLOWS, async ({ db, actorId }) => {
    const parsed = sharedProjectSchema.safeParse(await readJson(request));
    return parsed.success ? cohortAnswer(await saveSharedProject(db, { actorId, ...parsed.data })) : wrong(parsed.error);
  });
}
