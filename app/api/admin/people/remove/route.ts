import { removeAccount, removeAccountSchema } from "@/lib/admin/remove-account";
import { withStaff } from "@/lib/admin/staff-request";
import { forgetCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { errorResponse, jsonResponse, readJson } from "@/lib/api/respond";
import { avatarStoreFromEnv } from "@/lib/avatars/runtime";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 502: "unavailable", 503: "unavailable" } as const;

// POST /api/admin/people/remove: staff only. Turns off someone's router keys and closes their account.
export async function POST(request: Request) {
  return withStaff(request, async ({ db, actorId }) => {
    const parsed = removeAccountSchema.safeParse(await readJson(request));
    if (!parsed.success) return errorResponse(422, "validation", "Pick whose account to remove.");
    const [env, pictures] = await Promise.all([readRuntimeEnv(), avatarStoreFromEnv()]);
    const result = await removeAccount(db, { router: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN"), pictures, now: new Date() }, { actorId, ...parsed.data });
    // Some keys can be off, also when it stopped halfway.
    forgetCodeUse();
    return result.ok ? jsonResponse(result) : errorResponse(result.status, CODES[result.status], result.message);
  });
}
