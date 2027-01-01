import type { ZodType } from "zod";

import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import type { Refused } from "@/lib/brainstorm/board";
import type { Published, PublishList } from "@/lib/brainstorm/outgoing";
import type { Presser } from "@/lib/brainstorm/publish";
import { isFlagEnabled } from "@/lib/experiments/flags";
import { getPublisher, type Publisher } from "@/lib/github/write";

/** Someone who's signed in, from our own page, while a team's work can go to GitHub from here. */
export async function answer<T>(request: Request, schema: ZodType<T>, act: (db: Db, publisher: Publisher, who: Presser, body: T) => Promise<PublishList | Published | { is: "help"; help: string } | Refused | null>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "You're signed out. Sign in again in another tab, and then try again.");
    const { id, roles } = session.user;
    const publisher = await getPublisher();
    if (!publisher || !(await isFlagEnabled(db, "pick_work", { personId: id, roles }))) return errorResponse(404, "not_found", "That's switched off here. Do it on GitHub.");
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", parsed.error.issues.find(({ path }) => path[0] === "title" || path[0] === "done")?.message ?? "Something in that isn't right.");
    const result = await act(db, publisher, { userId: id, sessionId: session.id, roles }, parsed.data);
    if (!result) return errorResponse(404, "not_found", "You can't do that for this team here. You aren't on it now, or it doesn't plan here.");
    return "ok" in result ? errorResponse(409, "conflict", result.message) : jsonResponse(result);
  });
}
