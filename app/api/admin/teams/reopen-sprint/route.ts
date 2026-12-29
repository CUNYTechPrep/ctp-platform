import { TRACK_FELLOWS } from "@/lib/admin/scope";
import { withPermission } from "@/lib/admin/staff-request";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { reopenSprintSchema } from "@/lib/team-plan/sprint";
import { reopenSprint } from "@/lib/team-plan/sprints";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict" } as const;

// POST /api/admin/teams/reopen-sprint: the staff of the team's track. Opens a closed sprint again, so the team can change what it wrote.
export async function POST(request: Request) {
  return withPermission(request, TRACK_FELLOWS, async ({ db, actorId, who }) => {
    const parsed = reopenSprintSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick a team and a sprint.");
    const result = await reopenSprint(db, { ...parsed.data, actorId, who });
    return result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
