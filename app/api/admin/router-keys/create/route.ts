import { withPermission } from "@/lib/admin/staff-request";
import { checkNewKey, createKeySchema, createRouterKey, keyMaker } from "@/lib/ai/create-router-key";
import { forgetRouter, isCheck, notChecked, refusalResponse, routerCanCheck, saveResponse } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";
import { KEY_PERMISSIONS, keyRefusal } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

// POST /api/admin/router-keys/create: staff only. Makes a key for a fellow, a TA, an instructor or staff. The
// answer is the only time that anyone sees the key. With ?check=1 it makes none, and only says whether one more fits in what there is.
export async function POST(request: Request) {
  return withPermission(request, KEY_PERMISSIONS, async ({ db, actorId, who }) => {
    const body = await readJson(request);
    const router = keyMaker(await readRuntimeEnv());
    if (isCheck(request)) {
      const kind = createKeySchema.pick({ kind: true }).safeParse(body);
      if (!kind.success) return errorResponse(422, "validation", "Pick what the key is for.");
      return router && (await routerCanCheck()) ? saveResponse(await checkNewKey(router, kind.data.kind), true) : notChecked();
    }
    const parsed = createKeySchema.safeParse(body);
    if (!parsed.success) return errorResponse(422, "validation", "Pick a person and what the key is for.");
    const refusal = await keyRefusal(db, who, parsed.data.userId);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const result = await createRouterKey(db, router, { actorId, ...parsed.data });
    if (!result.ok) return refusalResponse(result);
    forgetRouter();
    return jsonResponse({ key: result.key, linked: result.linked, recorded: result.recorded, expires: result.expires }, 201);
  });
}
