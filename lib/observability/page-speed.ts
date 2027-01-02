// How long a page takes in someone's browser, as counts next to the ones in usage.ts. The Worker tells each
// page its own pattern, like /people/[id], and the browser sends that back with the times. So no address
// gets here, and nothing says who it was (docs/observability.md#how-long-pages-take-in-the-browser).

import { patternOf, type AppRoutes, type UsageSink } from "./usage";

/** Where components/ctp/page-speed.tsx sends them. The Worker answers it before the app, so nothing looks up who's signed in. */
export const PAGE_SPEED_PATH = "/api/page-speed";
/** In the place where a page or a change says which of the two it is. */
export const BROWSER_KIND = "browser";
export const MEASURES = ["firstContent", "mainContent", "response"] as const;
export type Measure = (typeof MEASURES)[number];

const LONGEST_MS = 60_000;
/** The page and three times take less than half of it. */
const MOST_LETTERS = 500;

/** The part of a rate limit binding that we use. */
type Limit = { limit(options: { key: string }): Promise<{ success: boolean }> };
type Bindings = { USAGE: UsageSink; PAGE_SPEED_LIMIT: Limit };

/** Only a deployed Worker has both, so on your own computer no page is measured. */
function bindingsOf(env: unknown): Bindings | null {
  const { USAGE, PAGE_SPEED_LIMIT } = (env ?? {}) as { USAGE?: Partial<UsageSink>; PAGE_SPEED_LIMIT?: Partial<Limit> };
  return typeof USAGE?.writeDataPoint === "function" && typeof PAGE_SPEED_LIMIT?.limit === "function" ? ({ USAGE, PAGE_SPEED_LIMIT } as Bindings) : null;
}

/** Tells a page that opened its own pattern, in a header that its browser can read. For a response that may be changed. */
export function tellPattern(response: Response, request: Request, env: unknown, { pages }: AppRoutes): Response {
  if (request.method !== "GET" || response.status !== 200 || !response.headers.get("content-type")?.startsWith("text/html") || !bindingsOf(env)) return response;
  const pattern = patternOf(new URL(request.url).pathname, pages);
  if (pattern) response.headers.append("Server-Timing", `page;desc="${pattern}"`);
  return response;
}

/** Empty when it's too long, without reading the rest. */
async function shortText(body: ReadableStream<Uint8Array> | null): Promise<string> {
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += decoder.decode(value, { stream: true });
    if (text.length > MOST_LETTERS) {
      await reader.cancel();
      return "";
    }
  }
}

/** Null for anything but a pattern of ours with times that can be real. */
function speedFrom(text: string, pages: readonly string[]): { page: string; times: [Measure, number][] } | null {
  const sent: unknown = JSON.parse(text);
  if (typeof sent !== "object" || sent === null) return null;
  const { page, ...rest } = sent as Record<string, unknown>;
  if (typeof page !== "string" || !pages.includes(page)) return null;
  const times = Object.entries(rest);
  const fits = times.every(([name, ms]) => MEASURES.some((measure) => measure === name) && Number.isInteger(ms) && (ms as number) >= 0 && (ms as number) <= LONGEST_MS);
  return fits ? { page, times: times as [Measure, number][] } : null;
}

/** Counts what one page sent. What doesn't fit, or is too much, isn't counted, and the answer never says so. */
export async function countPageSpeed(request: Request, env: unknown, { pages }: AppRoutes): Promise<Response> {
  try {
    const bindings = bindingsOf(env);
    // A browser sets this by itself, and another site can't change it.
    if (bindings && request.headers.get("sec-fetch-site") === "same-origin") {
      const speed = speedFrom(await shortText(request.body), pages);
      // By page and not by network, so we never have to look at where it came from.
      if (speed && (await bindings.PAGE_SPEED_LIMIT.limit({ key: speed.page })).success) {
        for (const [measure, ms] of speed.times) bindings.USAGE.writeDataPoint({ indexes: [`${BROWSER_KIND} ${speed.page}`.slice(0, 96)], blobs: [speed.page, BROWSER_KIND, measure, ""], doubles: [ms] });
      }
    }
  } catch {
    // Nothing to do: it's only a count.
  }
  return new Response(null, { status: 204 });
}
