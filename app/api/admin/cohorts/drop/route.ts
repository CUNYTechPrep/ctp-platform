import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { readCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { forgetRouter } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { wrong } from "@/lib/cohorts/answers";
import { dropSchema } from "@/lib/cohorts/cohorts";
import { dropFellow, undoDrop } from "@/lib/cohorts/drop";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 502: "unavailable", 503: "unavailable" } as const;

// POST /api/admin/cohorts/drop: staff only. Drops a fellow from a cohort and pauses their router keys, or undoes that.
export async function POST(request: Request) {
  return withPermission(request, "cohorts.manage", async ({ db, actorId }) => {
    const parsed = dropSchema.safeParse(await readJson(request));
    if (!parsed.success) return wrong(parsed.error);
    if (!saysWhy(parsed.data.note, parsed.data.drop)) return errorResponse(422, "validation", NOTE_NEEDED);
    const { drop, ...who } = parsed.data;
    const [env, asked] = [await readRuntimeEnv(), { actorId, now: new Date(), ...who }];
    const router = routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN");
    const result = drop ? await dropFellow(db, { router, readUse: () => readCodeUse(env) }, asked) : await undoDrop(db, router, asked);
    // A drop takes them off that cohort's teams, also when they keep their other keys. And someone can be off their team since the drop paused theirs.
    if (result.ok) await endPartnerKeys(db, actorId);
    // Some keys can be paused, also when it stopped halfway.
    forgetRouter();
    return result.ok ? jsonResponse(result) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
