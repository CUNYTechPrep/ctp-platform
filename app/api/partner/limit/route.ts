import { z } from "zod";

import { saveOwnerLimit } from "@/lib/ai/backend-owners";
import { forgetRouter } from "@/lib/ai/router-answer";
import { accountIdSchema, backendsRouter } from "@/lib/ai/router-backends";
import { errorResponse, jsonResponse, readJson, sameOriginOrResponse } from "@/lib/api/respond";
import { withAuth } from "@/lib/auth/runtime";
import { loadSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const bodySchema = z.strictObject({ account: accountIdSchema, limit: z.number().nonnegative().max(100_000).nullable() });
const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 422: "validation", 502: "unavailable", 503: "unavailable" } as const;

// PUT /api/partner/limit: the owner's own monthly limit for an account they own. It's the only thing an
// EPL partner can change. Staff can't use it either, so an owner's limit is always the owner's.
export async function PUT(request: Request) {
  const refused = sameOriginOrResponse(request);
  if (refused) return refused;
  return withAuth(async (auth, db) => {
    const session = await loadSession(auth, db, request.headers);
    if (!session) return errorResponse(401, "unauthenticated", "Sign in to continue.");
    if (!session.user.roles.includes("EPL_PARTNER")) return errorResponse(403, "forbidden", "Only the EPL partner who owns the account can do this.");
    const parsed = bodySchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Type an amount from $0 to $100,000.");
    const { account: backend, limit } = parsed.data;
    const result = await saveOwnerLimit(db, await backendsRouter(), { actorId: session.user.id, backend, limit });
    forgetRouter();
    // What the keys add up to stays with staff, so only whether it's more than the limit.
    return result.ok ? jsonResponse({ ok: true, tooLow: result.over }) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
