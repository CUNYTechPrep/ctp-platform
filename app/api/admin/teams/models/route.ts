import { teamModelsSchema } from "@/lib/admin/batch-words";
import { KEY_PERMISSIONS } from "@/lib/admin/scope";
import { withPermission } from "@/lib/admin/staff-request";
import { readCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { changeModels } from "@/lib/ai/model-grants";
import { PICK_MODELS } from "@/lib/ai/models";
import { forgetRouter, isCheck } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// POST /api/admin/teams/models: whoever handles the keys of a team. Gives models to teams or takes them away, which also
// takes them off the teams' keys. With ?check=1 it only says which teams would change and which wouldn't.
export async function POST(request: Request) {
  return withPermission(request, KEY_PERMISSIONS, async ({ db, actorId, who }) => {
    const parsed = teamModelsSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", PICK_MODELS);
    const { teams, ...change } = parsed.data;
    const [env, check] = [await readRuntimeEnv(), isCheck(request)];
    const result = await changeModels(db, routerWith(env, "CLASSROOM_ROUTER_SCOPES_TOKEN"), { teamIds: [...new Set(teams)] }, { actorId, who, ...change, check }, () => readCodeUse(env));
    if (!check) forgetRouter();
    if (result.ok) return jsonResponse(result);
    return jsonResponse({ error: result.status === 422 ? "validation" : "unavailable", message: result.message, people: result.people ?? [] }, result.status);
  });
}
