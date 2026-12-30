import { withManager } from "@/lib/admin/staff-request";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { saveTeams, saveTeamsSchema } from "@/lib/pitches/save-teams";

export const dynamic = "force-dynamic";

// POST /api/admin/teams/draft: the staff of a track, and its instructors. Adds the teams of a draft and puts everyone on them, all of it or nothing.
export async function POST(request: Request) {
  return withManager(request, async ({ db, actorId }) => {
    const parsed = saveTeamsSchema.safeParse(await readJson(request));
    if (!parsed.success) return wrong(parsed.error);
    return cohortAnswer(await saveTeams(db, { actorId, ...parsed.data }));
  });
}
