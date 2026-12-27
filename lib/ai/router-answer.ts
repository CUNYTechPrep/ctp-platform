// What the staff routes for the classroom router answer, and whether that router can say what a
// change would do.

import { errorResponse, jsonResponse } from "../api/respond";
import { readRuntimeEnv } from "../env";
import { forgetCodeUse } from "./classroom-router-usage";
import { routerWith } from "./create-router-key";
import { canCheck } from "./limit-names";
import { forgetBackends, getBackends, withNames } from "./router-backends";
import { readRouterLimits } from "./router-limits";
import type { Refused, SaveResult } from "./router-change";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict", 422: "validation", 502: "unavailable", 503: "unavailable" } as const;

/** With the backends that it doesn't fit in, when that's why. */
export async function refusalResponse(result: Refused): Promise<Response> {
  const { status, message, over } = withNames(result, result.over ? await getBackends() : { state: "off" });
  return over ? jsonResponse({ error: CODES[status], message, over }, status) : errorResponse(status, CODES[status], message);
}

/** After a change every page asks the router again. After a check nothing is different. */
export async function saveResponse(result: SaveResult, check = false): Promise<Response> {
  if (!check) forgetRouter();
  if (!result.ok) return refusalResponse(result);
  const { warnings } = withNames(result, result.warnings ? await getBackends() : { state: "off" });
  return jsonResponse({ ok: true, ...(warnings ? { warnings } : {}), ...(result.stops ? { stops: result.stops } : {}) });
}

export function forgetRouter(): void {
  forgetCodeUse();
  forgetBackends();
}

export const isCheck = (request: Request) => new URL(request.url).searchParams.get("check") === "1";

/** An older router doesn't know `check` and would save the change, so it's never asked. */
export async function routerCanCheck(): Promise<boolean> {
  if ((await getBackends()).state === "ok") return true;
  return canCheck(await readRouterLimits(routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_LIMITS_TOKEN")));
}

/** For a check that can't be made. The page then goes on without one, as before. */
export const notChecked = () => jsonResponse({ ok: true, checked: false });
