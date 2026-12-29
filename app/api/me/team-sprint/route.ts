import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import { MAX_NORTH_STAR, MAX_SPRINT_TEXT, northStarSchema, sprintStepSchema, sprintTextSchema } from "@/lib/team-plan/sprint";
import { closeSprint, saveNorthStar, saveSprintText, startSprint, type SprintResult } from "@/lib/team-plan/sprints";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict" } as const;

async function answer(request: Request, act: (db: Db, actorId: string, body: unknown) => Promise<SprintResult | null>, invalid = `Each box can have up to ${MAX_SPRINT_TEXT} characters.`): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to plan with your team.");
    const result = await act(db, session.user.id, await readJson(request));
    if (!result) return errorResponse(422, "validation", invalid);
    return result.ok ? jsonResponse({ ok: true }) : errorResponse(result.status, CODES[result.status], result.message);
  });
}

// PUT /api/me/team-sprint: saves the plan or the retro of a sprint, for the signed-in person's own team.
export async function PUT(request: Request) {
  return answer(request, async (db, actorId, body) => {
    const parsed = sprintTextSchema.safeParse(body);
    return parsed.success ? saveSprintText(db, { ...parsed.data, actorId }) : null;
  });
}

// PATCH /api/me/team-sprint: saves the North Star of their own team.
export async function PATCH(request: Request) {
  return answer(request, async (db, actorId, body) => {
    const parsed = northStarSchema.safeParse(body);
    return parsed.success ? saveNorthStar(db, { ...parsed.data, actorId }) : null;
  }, `Keep it to one sentence, up to ${MAX_NORTH_STAR} characters.`);
}

// POST /api/me/team-sprint: starts or finishes a sprint of their team.
export async function POST(request: Request) {
  return answer(request, async (db, actorId, body) => {
    const parsed = sprintStepSchema.safeParse(body);
    if (!parsed.success) return null;
    const { step, ...asked } = parsed.data;
    return (step === "start" ? startSprint : closeSprint)(db, { ...asked, actorId });
  });
}
