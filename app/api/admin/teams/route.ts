import { withManager } from "@/lib/admin/staff-request";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { saveTeam } from "@/lib/teams/service";
import { teamSchema } from "@/lib/teams/teams";

export const dynamic = "force-dynamic";

// POST /api/admin/teams: the staff of a track, and its instructors. Adds a team or changes one. lib/teams/service.ts checks which track.
export async function POST(request: Request) {
  return withManager(request, async ({ db, actorId }) => {
    const parsed = teamSchema.safeParse(await readJson(request));
    if (!parsed.success) return wrong(parsed.error);
    const result = await saveTeam(db, { actorId, ...parsed.data });
    // A partner can be off the team now.
    if (result.ok && (parsed.data.partners || parsed.data.noProject)) await endPartnerKeys(db, actorId);
    return cohortAnswer(result);
  });
}
