import type { ZodType } from "zod";

import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import type { Refused } from "@/lib/brainstorm/board";
import type { Published, PublishList } from "@/lib/brainstorm/outgoing";
import { makePublish, runPublish, type Presser } from "@/lib/brainstorm/publish";
import { listSchema, pressSchema } from "@/lib/brainstorm/shapes";
import { isFlagEnabled } from "@/lib/experiments/flags";
import { getPublisher, type Publisher } from "@/lib/github/write";

export const dynamic = "force-dynamic";

/** Someone who's signed in, from our own page, while the board and Publish are on. */
async function answer<T>(request: Request, schema: ZodType<T>, act: (db: Db, publisher: Publisher, who: Presser, body: T) => Promise<PublishList | Published | Refused | null>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "You're signed out. Sign in again in another tab, and then try again.");
    const { id, roles } = session.user;
    const publisher = await getPublisher();
    if (!publisher || !(await isFlagEnabled(db, "brainstorm", { personId: id, roles }))) return errorResponse(404, "not_found", "Publishing is switched off.");
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Something in that isn't right.");
    const result = await act(db, publisher, { userId: id, sessionId: session.id, roles }, parsed.data);
    if (!result) return errorResponse(404, "not_found", "This board is closed: the sprint is over, Planning isn't on for your team, or you aren't on it now.");
    return "ok" in result ? errorResponse(409, "conflict", result.message) : jsonResponse(result);
  });
}

// POST /api/me/brainstorm/publish: makes the list of what would go to GitHub. Nothing is sent.
export async function POST(request: Request) {
  return answer(request, listSchema, (db, publisher, who, { byItself, ...about }) => makePublish(db, publisher, who.userId, about, new Date(), "BOARD", { byItself }));
}

// PUT /api/me/brainstorm/publish: sends one saved list, one change a second.
export async function PUT(request: Request) {
  return answer(request, pressSchema, (db, publisher, who, { list }) => runPublish(db, publisher, who, list));
}
