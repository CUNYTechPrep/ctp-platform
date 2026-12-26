// The part every request about a fellow's own work shares: it comes from our
// pages, from someone signed in, who is a fellow in a section.

import { errorResponse, sameOriginOrResponse } from "../api/respond";
import { withAuth } from "../auth/runtime";
import { loadSession } from "../auth/session";
import type { Db } from "../auth/store";
import { fellowPlace, loadHomeworkViewer, placeToTalk, type HomeworkPlace } from "./access";

export const nothingHere = () => errorResponse(404, "not_found", "There's no homework here.");

export async function withFellow(request: Request, fn: (fellow: { db: Db; userId: string; place: HomeworkPlace }) => Promise<Response>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to do your homework.");
    const place = fellowPlace(await loadHomeworkViewer(db, session.user));
    return place ? fn({ db, userId: session.user.id, place }) : nothingHere();
  });
}

/**
 * For the interviewer, which a TA or an instructor can talk with too. A fellow is always a fellow here. For
 * anyone else it's the section they look after that has this problem, and `looking` says that no work is theirs.
 */
export async function withTalker(request: Request, itemId: string, fn: (talker: { db: Db; userId: string; place: HomeworkPlace; looking: boolean }) => Promise<Response>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to talk with the interviewer.");
    const talker = await placeToTalk(db, await loadHomeworkViewer(db, session.user), itemId);
    return talker ? fn({ db, userId: session.user.id, ...talker }) : nothingHere();
  });
}
