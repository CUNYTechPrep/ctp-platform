import { TRACK_FELLOWS } from "@/lib/admin/scope";
import { withPermission } from "@/lib/admin/staff-request";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { saveTeam } from "@/lib/teams/service";
import { teamSchema } from "@/lib/teams/teams";

export const dynamic = "force-dynamic";

// POST /api/admin/teams: the staff of a track. Adds a team or changes one. lib/teams/service.ts checks which track.
export async function POST(request: Request) {
  return withPermission(request, TRACK_FELLOWS, async ({ db, actorId }) => {
    const parsed = teamSchema.safeParse(await readJson(request));
    return parsed.success ? cohortAnswer(await saveTeam(db, { actorId, ...parsed.data })) : wrong(parsed.error);
  });
}
