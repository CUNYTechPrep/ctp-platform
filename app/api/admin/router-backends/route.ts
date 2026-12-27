import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { withPermission } from "@/lib/admin/staff-request";
import { routerWith } from "@/lib/ai/create-router-key";
import { isCheck, saveResponse } from "@/lib/ai/router-answer";
import { backendsSchema, changeBackends } from "@/lib/ai/router-backends";
import { errorResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// PUT /api/admin/router-backends: Admins, and whoever on staff owns the backend. changeBackends() says who may do what. Changes one of the router's accounts, which one is used for what,
// or which one a key uses. With ?check=1 it only says what would happen. Every router that knows this address knows that too.
export async function PUT(request: Request) {
  return withPermission(request, "admin.open", async ({ db, actorId, who }) => {
    const parsed = backendsSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Check the name and the amounts. A name has up to 40 letters.");
    const check = isCheck(request);
    if ("set" in parsed.data && !saysWhy(parsed.data.note, !check && (parsed.data.set.limit !== undefined || parsed.data.set.failoverMax !== undefined))) return errorResponse(422, "validation", NOTE_NEEDED);
    return saveResponse(await changeBackends(db, routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_BACKENDS_TOKEN"), { actorId, who, check, change: parsed.data }), check);
  });
}
