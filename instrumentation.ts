// vinext calls this for every error that nothing in a page or a route handler caught.

import { logError, routeName } from "@/lib/observability/log";
import type { AppRoutes } from "@/lib/observability/usage";

declare const __APP_ROUTES__: AppRoutes;

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
const TYPES = ["render", "route", "action", "middleware", "proxy"] as const;

/** The pattern of the page, like /people/[id], and never the address itself. */
export function onRequestError(error: unknown, request: { method?: string }, { routePath, routeType }: { routePath?: string; routeType?: string } = {}): void {
  // On your own computer vinext prints the error itself, as it is.
  if (process.env.VINEXT_QUIET !== "1") return;
  const route = routeName(routePath, [...__APP_ROUTES__.pages, ...__APP_ROUTES__.handlers]);
  logError("an error that nothing caught", { route, method: METHODS.find((each) => each === request.method), routeType: TYPES.find((each) => each === routeType) }, error);
}
