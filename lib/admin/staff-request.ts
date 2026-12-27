// The checks at the start of an admin route: the request comes from our own
// pages, and the person is signed in and may do this.

import { loadManager, type Manager } from "@/lib/admin/managers";
import { errorResponse, sameOriginOrResponse } from "@/lib/api/respond";
import type { AuthConfig } from "@/lib/auth/config";
import type { KeyValueStore } from "@/lib/auth/rate-limit";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";
import { can, type Permission, type Who } from "@/lib/permissions";

export type StaffRequest = { db: Db; actorId: string; who: Who; config: AuthConfig; kv: KeyValueStore | null };

export async function withPermission(request: Request, permission: Permission | readonly Permission[], answer: (staff: StaffRequest) => Promise<Response>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db, { config, kv }) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to continue.");
    if (![permission].flat().some((each) => can(session.user, each))) return errorResponse(403, "forbidden", "Only CTP staff can do this.");
    return answer({ db, actorId: session.user.id, who: session.user, config, kv });
  });
}

/** The same for what the staff of a track and its instructors both do. Which fellows and teams it's for is checked for each change. */
export async function withManager(request: Request, answer: (staff: StaffRequest & { manager: Manager }) => Promise<Response>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db, { config, kv }) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to continue.");
    const manager = await loadManager(db, session.user.id);
    if (!manager) return errorResponse(403, "forbidden", "Only CTP staff and instructors can do this.");
    return answer({ db, actorId: session.user.id, who: session.user, config, kv, manager });
  });
}
