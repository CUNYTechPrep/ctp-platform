// The checks at the start of a route for the backends that EPL partners bring: it comes from our own pages, and an EPL partner
// is signed in. Whose backend it is comes from the session, never from the request.

import { errorResponse, sameOriginOrResponse } from "../api/respond";
import { withAuth } from "../auth/runtime";
import { loadSession } from "../auth/session";
import type { Db } from "../auth/store";
import { readRuntimeEnv } from "../env";
import { routerWith, type Router } from "./create-router-key";

export async function ownerRequest(request: Request, answer: (owner: { db: Db; ownerId: string; router: Router | null }) => Promise<Response>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to continue.");
    if (!session.user.roles.includes("EPL_PARTNER")) return errorResponse(403, "forbidden", "Only an EPL partner can do this.");
    return answer({ db, ownerId: session.user.id, router: routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_BROUGHT_TOKEN") });
  });
}
