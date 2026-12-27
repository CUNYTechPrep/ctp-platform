import { readCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { turnOffOwnKey, turnOffSchema } from "@/lib/ai/own-keys";
import { forgetRouter } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 422: "validation", 502: "unavailable", 503: "unavailable" } as const;

// POST /api/me/keys/off: turns off one of the signed-in person's own router keys for good, or one of a team they're on.
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;

  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to turn off a key.");
    const parsed = turnOffSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick one of your keys.");
    const env = await readRuntimeEnv();
    const result = await turnOffOwnKey(db, { stopper: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"), readUse: () => readCodeUse(env) }, { userId: session.user.id, ...parsed.data });
    if (!result.ok) return errorResponse(result.status, CODES[result.status], result.message);
    forgetRouter();
    return jsonResponse({ ok: true });
  });
}
