// What Cloudflare runs: vinext's handler, with two headers on every answer, a count of
// which page or feature it was, how long pages took in the browser, and nothing thrown to Cloudflare, which would keep its whole text
// (docs/observability.md).

import { AsyncLocalStorage } from "node:async_hooks";

import handler from "vinext/server/fetch-handler";

import { guardConsole, logError, methodName, routeName } from "@/lib/observability/log";
import { countPageSpeed, PAGE_SPEED_PATH, tellPattern } from "@/lib/observability/page-speed";
import { countUse, patternOf, type AppRoutes } from "@/lib/observability/usage";
import { keepAddressPrivate, keepOutOfSearch } from "@/lib/robots";
import { asSample, fromSample, KEPT_AS } from "@/lib/staging/samples";

export * from "vinext/server/fetch-handler";

declare const __APP_ROUTES__: AppRoutes;

/** Whether this request is a made-up person's, for everything that runs because of it. Only staging asks. */
const samples = new AsyncLocalStorage<boolean>();
(globalThis as { [KEPT_AS]?: typeof samples })[KEPT_AS] = samples;

type Context = { waitUntil(work: Promise<unknown>): void };

/** The same context, but work after the answer that fails is logged by us. */
const guarded = <C extends Context>(context: C): C =>
  new Proxy(context, {
    get(target, name) {
      if (name === "waitUntil") return (work: Promise<unknown>) => target.waitUntil(Promise.resolve(work).catch((error: unknown) => logError("app.background.crashed", {}, error)));
      const value: unknown = Reflect.get(target, name, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

/** The same answer. When it stops halfway, that's logged by us, and Cloudflare only gets a fixed text. */
function keepErrorsIn(response: Response, method: string): Response {
  // One with a length is a file or a finished text.
  if (!response.body || response.headers.has("content-length")) return response;
  const reader = response.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  // Cloudflare reads it later, when nothing says anymore whose request it was.
  const inRequest = AsyncLocalStorage.snapshot();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await inRequest(() => reader.read());
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        logError("app.answer.stopped", { method: methodName(method) }, error);
        controller.error(new Error("An answer stopped halfway."));
      }
    },
    cancel: (reason) => reader.cancel(reason).catch(() => {}),
  });
  return new Response(body, response);
}

const worker: typeof handler = {
  ...handler,
  fetch: async (...args: Parameters<typeof handler.fetch>) => {
    const [request, env, context] = args;
    if (request.method === "POST" && new URL(request.url).pathname === PAGE_SPEED_PATH) return keepAddressPrivate(keepOutOfSearch(await countPageSpeed(request, env, __APP_ROUTES__)));
    const sample = asSample(request, (env ?? {}) as Record<string, unknown>);
    if (sample) args[0] = sample;
    const { USAGE, VINEXT_QUIET } = (env ?? {}) as { USAGE?: unknown; VINEXT_QUIET?: unknown };
    // Set where Cloudflare keeps the logs. On your own computer you see an error as it is.
    const isDeployed = VINEXT_QUIET === "1";
    if (isDeployed) {
      guardConsole();
      if (context) args[2] = guarded(context as Context) as typeof context;
    }
    const start = Date.now();
    let response: Response;
    try {
      response = await samples.run(sample !== null, async () => {
        const answer = await handler.fetch(...args);
        return isDeployed ? keepErrorsIn(answer, request.method) : answer;
      });
      if (sample) response = fromSample(response);
    } catch (error) {
      if (!isDeployed) throw error;
      const path = new URL(request.url).pathname.replace(/\.rsc$/, "");
      logError("app.request.crashed", { route: routeName(patternOf(path, [...__APP_ROUTES__.pages, ...__APP_ROUTES__.handlers])), method: methodName(request.method) }, error);
      response = new Response("Something went wrong. Try again in a moment.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    countUse(USAGE, request, response.status, Date.now() - start, __APP_ROUTES__);
    return tellPattern(keepAddressPrivate(keepOutOfSearch(response)), request, env, __APP_ROUTES__);
  },
};

export default worker;
