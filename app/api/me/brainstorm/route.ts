import { getRouter } from "@/lib/ai/classroom-router";
import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { askWithTeam } from "@/lib/brainstorm/service";
import { askSchema, type Reply } from "@/lib/brainstorm/shapes";
import { isFlagEnabled } from "@/lib/experiments/flags";
import { BRAINSTORM_HELP_NOTE } from "@/lib/homework/help-note";
import { soundsLikeTrouble } from "@/lib/homework/reply-rules";

export const dynamic = "force-dynamic";

const reply = (body: Reply) => jsonResponse(body);

// POST /api/me/brainstorm: a question of someone on a team, with the session it's from. None of it is saved.
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to brainstorm.");
    const { id, roles } = session.user;
    if (!(await isFlagEnabled(db, "brainstorm", { personId: id, roles }))) return errorResponse(404, "not_found", "Brainstorm is switched off.");
    const parsed = askSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", parsed.error.issues[0]?.message ?? "Something in that isn't right.");
    // Words we know don't go to the AI at all. It looks for the rest itself (lib/brainstorm/ask.ts). The page shows where to get help.
    if (soundsLikeTrouble(parsed.data.messages.at(-1)!.text)) return reply({ ai: "help", help: BRAINSTORM_HELP_NOTE });
    const answer = await askWithTeam(db, await getRouter(), { userId: id, ...parsed.data }, new Date());
    return answer ? reply(answer) : errorResponse(404, "not_found", "Brainstorm isn't on for your team, or you aren't on it now.");
  });
}
