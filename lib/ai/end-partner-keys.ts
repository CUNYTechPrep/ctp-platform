// After a change that can take someone off a partner's project: the keys they had for it are turned off. For the routes.

import type { Db } from "../auth/store";
import { readRuntimeEnv } from "../env";
import { logError } from "../observability/log";
import { stopLostKeys } from "./brought-keys";
import { routerWith } from "./create-router-key";
import { forgetRouter } from "./router-answer";

/** It never fails the change itself. What's left is on the staff page with the partners' backends, with a button to try again. */
export async function endPartnerKeys(db: Db, actorId: string): Promise<void> {
  try {
    const env = await readRuntimeEnv();
    const done = await stopLostKeys(db, { reader: routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), stopper: routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") }, actorId);
    if (!done) logError("router.partner_keys.not_stopped");
    // One that's left can be off too, when the answer got lost.
    else if (done.stopped + done.left > 0) forgetRouter();
  } catch {
    // Some of them can be off by then.
    forgetRouter();
    logError("router.partner_keys.not_stopped");
  }
}
