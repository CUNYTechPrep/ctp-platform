import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { takeOffStaff, takeOffStaffSchema } from "@/lib/admin/take-off-staff";
import { readCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { forgetRouter } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 502: "unavailable", 503: "unavailable" } as const;

// POST /api/admin/people/take-off-staff: for Admins. With `seen: null` it only answers what someone would lose
// with the Staff role. With the answer's `seen` it takes all of that away.
export async function POST(request: Request) {
  return withPermission(request, "staff.manage", async ({ db, actorId }) => {
    const parsed = takeOffStaffSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", parsed.error.issues[0]?.message ?? "Choose the roles again.");
    if (!saysWhy(parsed.data.note, parsed.data.seen !== null)) return errorResponse(422, "validation", NOTE_NEEDED);
    const env = await readRuntimeEnv();
    const result = await takeOffStaff(db, { router: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"), scopes: routerWith(env, "CLASSROOM_ROUTER_SCOPES_TOKEN"), backends: routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), readUse: () => readCodeUse(env), now: new Date() }, { actorId, ...parsed.data });
    // Some keys can be off or have fewer models, also when it stopped halfway.
    if (parsed.data.seen !== null) forgetRouter();
    if (result.ok ? result.saved : result.left) await endPartnerKeys(db, actorId);
    return result.ok ? jsonResponse(result) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
