import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { pickStepSchema } from "@/lib/brainstorm/pick";
import { stepOnPick } from "@/lib/brainstorm/service";
import { isFlagEnabled } from "@/lib/experiments/flags";
import { getPublisher } from "@/lib/github/write";

export const dynamic = "force-dynamic";

// PUT /api/me/team-work: puts an issue in a sprint of the signed-in person's own team or takes it out, or says who does it or how big it is. Nothing goes to GitHub yet.
export async function PUT(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "You're signed out. Sign in again in another tab, and then try again.");
    const { id, roles } = session.user;
    if (!(await getPublisher()) || !(await isFlagEnabled(db, "pick_work", { personId: id, roles }))) return errorResponse(404, "not_found", "Picking work is switched off here. Give the issue its milestone on GitHub.");
    const parsed = pickStepSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Something in that isn't right.");
    const result = await stepOnPick(db, id, parsed.data, new Date());
    if (!result) return errorResponse(404, "not_found", "You can't change this sprint's work anymore. It's over, or you aren't on the team now.");
    return "ok" in result ? errorResponse(409, "conflict", result.message) : jsonResponse(result);
  });
}
