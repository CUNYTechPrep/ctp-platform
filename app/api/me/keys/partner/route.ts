import { createPartnerKey, newPartnerKeySchema } from "@/lib/ai/brought-keys";
import { readBrought } from "@/lib/ai/brought-backends";
import { readCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { forgetRouter } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 422: "validation", 502: "unavailable", 503: "unavailable" } as const;

// POST /api/me/keys/partner: a key for the signed-in fellow, for the backend of a partner whose project they work on. The
// answer is the only time that anyone sees the key.
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to make a key.");
    const parsed = newPartnerKeySchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", parsed.error.issues[0]?.path[0] === "name" ? parsed.error.issues[0].message : "Give the key a name, and pick its models.");
    const env = await readRuntimeEnv();
    const result = await createPartnerKey(db, { maker: routerWith(env, "CLASSROOM_ROUTER_SCOPES_TOKEN"), stopper: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"), readAll: () => readBrought(routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), null), readUse: () => readCodeUse(env) }, { userId: session.user.id, ...parsed.data });
    // Also after a refusal: there can be a key by then that was turned off again.
    forgetRouter();
    return result.ok ? jsonResponse({ key: result.key, name: result.name, expires: result.expires }, 201) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
