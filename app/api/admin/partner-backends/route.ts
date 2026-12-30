import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { changeByStaff, needsWhy, staffChangeSchema } from "@/lib/ai/brought-backends";
import { routerWith } from "@/lib/ai/create-router-key";
import { saveResponse } from "@/lib/ai/router-answer";
import { errorResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// PUT /api/admin/partner-backends: Admins. Approves the address of a backend that a partner brought, turns it on or off, takes a
// model off it, sets CTP's limits for it, or deletes it when its owner left.
export async function PUT(request: Request) {
  return withPermission(request, "router.accounts", async ({ db, actorId }) => {
    const parsed = staffChangeSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Check what you typed. A limit is a whole number of tokens.");
    if (!saysWhy(parsed.data.note, needsWhy(parsed.data))) return errorResponse(422, "validation", NOTE_NEEDED);
    const env = await readRuntimeEnv();
    return saveResponse(await changeByStaff(db, { router: routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), deleter: routerWith(env, "CLASSROOM_ROUTER_BROUGHT_TOKEN") }, { actorId, asked: parsed.data }));
  });
}
