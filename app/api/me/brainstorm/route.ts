import type { ZodType } from "zod";

import { getRouter } from "@/lib/ai/classroom-router";
import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import type { Refused } from "@/lib/brainstorm/board";
import { askAboutBoard, checkWritten, lookAtBoard, stepOnBoard } from "@/lib/brainstorm/service";
import { askSchema, changeBoardSchema, type BoardAnswer } from "@/lib/brainstorm/shapes";
import { isFlagEnabled } from "@/lib/experiments/flags";

export const dynamic = "force-dynamic";

/** Someone who's signed in, while it isn't switched off for everyone. */
function answer(request: Request, act: (db: Db, userId: string) => Promise<BoardAnswer | Refused | Response | null>): Promise<Response> {
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "You're signed out. Sign in again in another tab, and what you typed here stays.");
    const { id, roles } = session.user;
    if (!(await isFlagEnabled(db, "brainstorm", { personId: id, roles }))) return errorResponse(404, "not_found", "Brainstorm is switched off.");
    const result = await act(db, id);
    if (result instanceof Response) return result;
    if (!result) return errorResponse(404, "not_found", "This board is closed: the sprint is over, Brainstorm isn't on for your team, or you aren't on it now.");
    return "ok" in result ? errorResponse(409, "conflict", result.message) : jsonResponse(result);
  });
}
async function withBody<T>(request: Request, schema: ZodType<T>, act: (db: Db, userId: string, body: T) => Promise<BoardAnswer | Refused | null>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return answer(request, async (db, userId) => {
    const parsed = schema.safeParse(await readJson(request));
    return parsed.success ? act(db, userId, parsed.data) : errorResponse(422, "validation", parsed.error.issues[0]?.message ?? "Something in that isn't right.");
  });
}

// GET /api/me/brainstorm?team=&sprint=&stamp=: the board of their team, or that it's the same as the one they have.
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const [teamId, sprint, stamp] = [query.get("team") ?? "", Number(query.get("sprint")), query.get("stamp") ?? ""];
  return answer(request, async (db, userId) => (teamId && Number.isInteger(sprint) && sprint > 0 ? lookAtBoard(db, userId, { teamId, sprint, stamp }, (await getRouter()) !== null, new Date()) : errorResponse(422, "validation", "Say which board.")));
}

// PUT /api/me/brainstorm: one step on the board of their team.
export async function PUT(request: Request) {
  return withBody(request, changeBoardSchema, async (db, userId, body) => stepOnBoard(db, userId, body, (await getRouter()) !== null, new Date()));
}

// POST /api/me/brainstorm: asks the AI about an idea, or about the board. The idea isn't saved. With `wrote`, it only asks whether whoever wrote that may need a person.
export async function POST(request: Request) {
  return withBody(request, askSchema, async (db, userId, body) => (body.wrote ? checkWritten(db, await getRouter(), userId, { teamId: body.teamId, wrote: body.wrote }, new Date()) : askAboutBoard(db, await getRouter(), userId, body, new Date())));
}
