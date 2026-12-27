import { withPermission } from "@/lib/admin/staff-request";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { checkNewKey, createKeySchema, newKeyKindSchema, createRouterKey, keyMaker, routerWith, SHARING_UNKNOWN, sharesWithFor } from "@/lib/ai/create-router-key";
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
      const kind = newKeyKindSchema.safeParse(body);
      if (!kind.success) return errorResponse(422, "validation", "Pick what the key is for.");
      return router && (await routerCanCheck()) ? saveResponse(await checkNewKey(router, kind.data.kind), true) : notChecked();
    }
    const parsed = createKeySchema.safeParse(body);
    if (!parsed.success) return errorResponse(422, "validation", "Pick a person or a team, and what the key is for.");
    const { userId, team, ...key } = parsed.data;
    // One of them is there, which the schema checks.
    const owner = team ? { userId: null, team } : { userId: userId! };
    const refusal = team ? await teamRefusal(db, who, team.id) : await keyRefusal(db, who, userId);
    if (refusal) return errorResponse(403, "forbidden", refusal);
    const sharesWith = await sharesWithFor(db, team ? { teamId: team.id } : { userId: userId! }, await getCodeUse());
    if (sharesWith === "unknown") return refusalResponse(SHARING_UNKNOWN);
    const result = await createRouterKey(db, router, { actorId, ...key, ...owner, sharesWith }, fetch, routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"));
    if (!result.ok) return refusalResponse(result);
    forgetRouter();
    return jsonResponse({ key: result.key, linked: result.linked, recorded: result.recorded, expires: result.expires }, 201);
  });
}
