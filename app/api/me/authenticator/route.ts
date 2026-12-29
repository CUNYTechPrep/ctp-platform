import { z } from "zod";

import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { connectApp } from "@/lib/auth/authenticator";
import { canUseBoth } from "@/lib/auth/policy";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";
import { SIX_DIGITS } from "@/lib/auth/typed-code";

export const dynamic = "force-dynamic";

const schema = z.object({ code: z.string().min(1).max(40) }).strict();
const CODES = { 409: "conflict", 422: "validation", 429: "unavailable" } as const;

// POST /api/me/authenticator: connects an authenticator app for whoever is signed in with GitHub, so that email links work for them too.
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db, { config }) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to connect an app.");
    if (!canUseBoth(session.user.roles)) return errorResponse(403, "forbidden", "Your account doesn't use both GitHub and email links.");
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", SIX_DIGITS);
    const result = await connectApp(db, config.secret, { sessionId: session.id, userId: session.user.id }, parsed.data.code, new Date());
    return result.ok ? jsonResponse(result) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
