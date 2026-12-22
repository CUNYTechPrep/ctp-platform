// The part every request about a fellow's own work shares: it comes from our
// pages, from someone signed in, who is a fellow in a section.

import { errorResponse, sameOriginOrResponse } from "../api/respond";
import { withAuth } from "../auth/runtime";
import { loadSession } from "../auth/session";
import type { Db } from "../auth/store";
import { fellowPlace, loadHomeworkViewer, type HomeworkPlace } from "./access";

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
