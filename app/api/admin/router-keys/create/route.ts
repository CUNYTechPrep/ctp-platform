import { withPermission } from "@/lib/admin/staff-request";
import { readCodeUse } from "@/lib/ai/classroom-router-usage";
import { checkNewKey, createKeySchema, createStaffKey, keyMaker, newKeyModelsSchema, routerWith } from "@/lib/ai/create-router-key";
import { canMix } from "@/lib/ai/model-grants";
import { forgetRouter, isCheck, notChecked, refusalResponse, routerCanCheck, saveResponse } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";
import { KEY_PERMISSIONS, keyRefusal } from "@/lib/admin/scope";
import { teamRefusal } from "@/lib/teams/service";

export const dynamic = "force-dynamic";

// POST /api/admin/router-keys/create: staff only. Makes a key for a fellow, a TA, an instructor, staff or a team. The
// answer is the only time that anyone sees the key. With ?check=1 it makes none, and only says whether one more fits in what there is.
export async function POST(request: Request) {
  return withPermission(request, KEY_PERMISSIONS, async ({ db, actorId, who }) => {
    const body = await readJson(request);
    const env = await readRuntimeEnv();
    const router = keyMaker(env);
    if (isCheck(request)) {
      const models = newKeyModelsSchema.safeParse(body);
      if (!models.success) return errorResponse(422, "validation", "Pick what the key is for.");
      return router && (await routerCanCheck()) ? saveResponse(await checkNewKey(router, models.data.models), true) : notChecked();
    }
    const parsed = createKeySchema.safeParse(body);
    if (!parsed.success) return errorResponse(422, "validation", "Pick a person or a team, and what the key is for.");
    const { userId, team, ...key } = parsed.data;
    // One of them is there, which the schema checks.
    const owner = team ? { userId: null, team } : { userId: userId! };
    const refusal = team ? await teamRefusal(db, who, team.id) : await keyRefusal(db, who, userId);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const result = await createStaffKey(db, { maker: router, stopper: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"), readUse: () => readCodeUse(env), readMix: () => canMix(routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN")) }, { actorId, ...key, ...owner });
    // Also when it went wrong, because there can be a key to look for in the table.
    forgetRouter();
    if (!result.ok) return refusalResponse(result);
    return jsonResponse({ key: result.key, linked: result.linked, recorded: result.recorded, expires: result.expires }, 201);
  });
}
