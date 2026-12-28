import { readCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { canMix } from "@/lib/ai/model-grants";
import { createOwnKey, newOwnKeySchema } from "@/lib/ai/own-keys";
import { forgetRouter } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 422: "validation", 502: "unavailable", 503: "unavailable" } as const;

// POST /api/me/keys: makes a router key for the signed-in person, or for a team they're on. Staff can ask for limits of its own. The answer is the only time that
// anyone sees the key. Whose it is comes from the session, never from the request.
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to make a key.");
    const parsed = newOwnKeySchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", ["name", "note"].includes(String(parsed.error.issues[0]?.path[0])) ? parsed.error.issues[0]!.message : "Give the key a name, and pick what it's for.");
    const env = await readRuntimeEnv();
    const result = await createOwnKey(db, { maker: keyMaker(env), stopper: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"), limiter: routerWith(env, "CLASSROOM_ROUTER_LIMITS_TOKEN"), readUse: () => readCodeUse(env), readMix: () => canMix(routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN")) }, { userId: session.user.id, ...parsed.data });
    // Also after a refusal: there can be a key by then that was turned off again.
    forgetRouter();
    if (!result.ok) return errorResponse(result.status, CODES[result.status], result.message);
    return jsonResponse({ key: result.key, name: result.name, expires: result.expires }, 201);
  });
}
