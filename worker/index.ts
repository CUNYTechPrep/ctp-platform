// What Cloudflare runs: vinext's handler, with two headers on every answer, and a
// count of which page or feature it was (docs/observability.md).

import handler from "vinext/server/fetch-handler";

import { guardConsole } from "@/lib/observability/log";
import { countUse, type AppRoutes } from "@/lib/observability/usage";
import { keepAddressPrivate, keepOutOfSearch } from "@/lib/robots";

export * from "vinext/server/fetch-handler";

declare const __APP_ROUTES__: AppRoutes;

const worker: typeof handler = {
  ...handler,
  fetch: async (...args: Parameters<typeof handler.fetch>) => {
    const [request, env] = args;
    const { USAGE, VINEXT_QUIET } = (env ?? {}) as { USAGE?: unknown; VINEXT_QUIET?: unknown };
    // Set where Cloudflare keeps the logs. On your own computer you see an error as it is.
    if (VINEXT_QUIET === "1") guardConsole();
    const start = Date.now();
    const response = await handler.fetch(...args);
    countUse(USAGE, request, response.status, Date.now() - start, __APP_ROUTES__);
    return keepAddressPrivate(keepOutOfSearch(response));
  },
};

export default worker;
