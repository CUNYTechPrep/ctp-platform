import { z } from "zod";

import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { enterCode } from "@/lib/auth/authenticator";
import { withAuth } from "@/lib/auth/runtime";
import { loadWaiting } from "@/lib/auth/session";
import { SIX_DIGITS } from "@/lib/auth/typed-code";

export const dynamic = "force-dynamic";

const schema = z.object({ code: z.string().min(1).max(40) }).strict();
const CODES = { 409: "conflict", 422: "validation", 429: "unavailable" } as const;

// POST /api/sign-in/code: the code after an email link. It's only for a session that waits for one, and a right code opens it.
export async function POST(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (_auth, db, { config }) => {
    const waiting = await loadWaiting(db, config.secret, request.headers);
    if (!waiting) return errorResponse(401, "unauthenticated", "Your sign-in ended. Go back to sign in and ask for a new link.");
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", SIX_DIGITS);
    const result = await enterCode(db, config.secret, waiting, parsed.data.code, new Date());
    return result.ok ? jsonResponse(result) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
