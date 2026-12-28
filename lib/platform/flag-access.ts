// Who may change feature flags. Fellows control every flag, except the ones in lib/experiments/locked-flags.ts.
// Those take `flags.manage`.

import { errorResponse, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession, type CurrentSession } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import { isDroppedOut } from "@/lib/cohorts/dropped";
import { can } from "@/lib/permissions";

export type FlagAccess = "all" | "unlocked" | "none";

/** "unlocked" is a fellow, and nobody who was dropped. */
export async function flagAccess(db: Db, user: CurrentSession["user"]): Promise<FlagAccess> {
  if (can(user, "flags.manage")) return "all";
  return user.roles.includes("FELLOW") && !(await isDroppedOut(db, user.id)) ? "unlocked" : "none";
}

/** The start of the route that changes flags. The answer still has to look whether the flag is locked. */
export async function withFlagChanger(request: Request, answer: (by: { db: Db; actorId: string; /** Locked ones too. */ all: boolean }) => Promise<Response>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to continue.");
    const access = await flagAccess(db, session.user);
    if (access === "none") return errorResponse(403, "forbidden", "Only fellows and CTP staff can do this.");
    return answer({ db, actorId: session.user.id, all: access === "all" });
  });
}
