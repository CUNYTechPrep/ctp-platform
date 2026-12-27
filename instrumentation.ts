// vinext calls this for every error that nothing in a page or a route handler caught.

import { logError, methodName, routeName, routeTypeName } from "@/lib/observability/log";

/** Logs it with the pattern of the page, like /people/[id], and never the address itself. */
export function onRequestError(error: unknown, request: { method?: string }, { routePath, routeType }: { routePath?: string; routeType?: string } = {}): void {
  // On your own computer vinext prints the error itself, as it is.
  if (process.env.VINEXT_QUIET !== "1") return;
  logError("app.error.uncaught", { route: routeName(routePath), method: methodName(request.method), routeType: routeTypeName(routeType) }, error);
}
