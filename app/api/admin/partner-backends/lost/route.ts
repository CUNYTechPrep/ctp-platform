import { withPermission } from "@/lib/admin/staff-request";
import { stopLostKeys } from "@/lib/ai/brought-keys";
import { routerWith } from "@/lib/ai/create-router-key";
import { forgetRouter } from "@/lib/ai/router-answer";
import { errorResponse, jsonResponse } from "@/lib/api/respond";
import { readRuntimeEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

// POST /api/admin/partner-backends/lost: Admins. Turns off the keys for a partner's backend whose fellow isn't on the project
// anymore. That happens by itself when someone leaves a team, and this is for the ones that didn't work then.
export async function POST(request: Request) {
  return withPermission(request, "router.accounts", async ({ db, actorId }) => {
    const env = await readRuntimeEnv();
    const done = await stopLostKeys(db, { reader: routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), stopper: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") }, actorId);
    forgetRouter();
    if (!done) return errorResponse(503, "unavailable", "The classroom router isn't answering, so nothing changed. Try again in a minute.");
    return done.left > 0 ? errorResponse(503, "unavailable", `${done.left === 1 ? "One key still works" : `${done.left} keys still work`}. Try again in a minute.`) : jsonResponse({ stopped: done.stopped });
  });
}
