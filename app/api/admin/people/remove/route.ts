import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { removeAccount, removeAccountSchema } from "@/lib/admin/remove-account";
import { withPermission } from "@/lib/admin/staff-request";
import { deleteBroughtOf } from "@/lib/ai/brought-backends";
import { routerWith } from "@/lib/ai/create-router-key";
import { endPartnerKeys } from "@/lib/ai/end-partner-keys";
import { forgetRouter } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { avatarStoreFromEnv } from "@/lib/avatars/runtime";
import { readRuntimeEnv } from "@/lib/env";
import { PEOPLE_PERMISSIONS } from "@/lib/admin/scope";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 502: "unavailable", 503: "unavailable" } as const;

// POST /api/admin/people/remove: staff only. Turns off someone's router keys and closes their account.
export async function POST(request: Request) {
  return withPermission(request, PEOPLE_PERMISSIONS, async ({ db, actorId }) => {
    const parsed = removeAccountSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick whose account to remove.");
    if (!saysWhy(parsed.data.note)) return errorResponse(422, "validation", NOTE_NEEDED);
    const [env, pictures] = await Promise.all([readRuntimeEnv(), avatarStoreFromEnv()]);
    const result = await removeAccount(db, { router: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"), backends: routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), pictures, now: new Date() }, { actorId, ...parsed.data });
    // An EPL partner's own AI keys go too, and then the fellows' keys for them. Also when the account closed, and only the last look at its backends failed.
    if (result.ok || result.left) {
      await deleteBroughtOf(db, routerWith(env, "CLASSROOM_ROUTER_BROUGHT_TOKEN"), { actorId, ownerId: parsed.data.userId });
      await endPartnerKeys(db, actorId);
    }
    // Some keys can be off, also when it stopped halfway.
    forgetRouter();
    return result.ok ? jsonResponse(result) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
