// The part every request from a TA or an instructor shares: it comes from our
// pages, from someone signed in, who looks after a section. Whether it's their
// section is for the code behind it to check.

import { errorResponse, sameOriginOrResponse } from "../api/respond";
import { withAuth } from "../auth/runtime";
import { loadSession } from "../auth/session";
import type { Db } from "../auth/store";
import { loadHomeworkViewer, type HomeworkViewer } from "./access";
import { nothingHere } from "./fellow-request";

export async function withReviewer(request: Request, fn: (reviewer: { db: Db; viewer: HomeworkViewer }) => Promise<Response>): Promise<Response> {
  return sameOriginOrResponse(request) ?? asReviewer(request, fn);
}

/** The same for a request that only reads. A browser doesn't say which page those come from, and no other site can read the answer. */
export async function asReviewer(request: Request, fn: (reviewer: { db: Db; viewer: HomeworkViewer }) => Promise<Response>): Promise<Response> {
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to answer this.");
    const viewer = await loadHomeworkViewer(db, session.user);
    return viewer.places.some(({ role }) => role !== "FELLOW") ? fn({ db, viewer }) : nothingHere();
  });
}
