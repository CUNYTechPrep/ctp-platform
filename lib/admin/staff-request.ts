// The checks at the start of a staff-only route: the request comes from our own
// pages, and the person is signed in and is STAFF.

import { errorResponse, sameOriginOrResponse } from "@/lib/api/respond";
import type { AuthConfig } from "@/lib/auth/config";
import type { KeyValueStore } from "@/lib/auth/rate-limit";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import type { Db } from "@/lib/auth/store";

export type StaffRequest = { db: Db; actorId: string; config: AuthConfig; kv: KeyValueStore | null };

export async function withStaff(request: Request, answer: (staff: StaffRequest) => Promise<Response>): Promise<Response> {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db, { config, kv }) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to continue.");
    if (!session.user.roles.includes("STAFF")) return errorResponse(403, "forbidden", "Only CTP staff can do this.");
    return answer({ db, actorId: session.user.id, config, kv });
  });
}
