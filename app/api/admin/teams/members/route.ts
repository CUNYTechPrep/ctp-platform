import { withManager } from "@/lib/admin/staff-request";
import { readJson } from "@/lib/api/respond";
import { cohortAnswer, wrong } from "@/lib/cohorts/answers";
import { setTeamMember } from "@/lib/teams/service";
import { teamMemberSchema } from "@/lib/teams/teams";

export const dynamic = "force-dynamic";

// POST /api/admin/teams/members: the staff of a track, and its instructors. Puts a fellow on a team, or takes them off it.
export async function POST(request: Request) {
  return withManager(request, async ({ db, actorId }) => {
    const parsed = teamMemberSchema.safeParse(await readJson(request));
    return parsed.success ? cohortAnswer(await setTeamMember(db, { actorId, ...parsed.data })) : wrong(parsed.error);
  });
}
