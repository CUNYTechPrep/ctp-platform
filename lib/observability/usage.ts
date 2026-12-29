// Which pages and features get used, as counts. Each one is a data point in
// Cloudflare's Analytics Engine: the page's pattern, like /people/[id], and never
// its real address or who opened it. What people do is in the events table
// (docs/events.md). This is for every page, without a line of code in it.

export type AppRoutes = { pages: string[]; handlers: string[] };
export type UsagePoint = { route: string; kind: "page" | "action"; method: string; result: "ok" | "sent on" | "refused" | "failed"; ms: number };
/** The part of an Analytics Engine binding that we use. */
export type UsageSink = { writeDataPoint(point: { indexes: string[]; blobs: string[]; doubles: number[] }): void };

/** In the place where a page or a change says which of the two it is. */
export const FLAG_KIND = "flag";

const isOpen = (segment: string) => segment.startsWith("[");

/** The pattern of an address, or null when it isn't one of these. A fixed part goes before an open one, like in the router. */
export function patternOf(path: string, patterns: readonly string[]): string | null {
  const parts = path.split("/").filter(Boolean);
  const fits = patterns.filter((pattern) => {
    const segments = pattern.split("/").filter(Boolean);
    const last = segments.at(-1) ?? "";
    const rest = last.startsWith("[...") || last.startsWith("[[...");
    if (rest ? parts.length < segments.length - (last.startsWith("[[") ? 1 : 0) : parts.length !== segments.length) return false;
    return segments.every((segment, at) => isOpen(segment) || segment === parts[at]);
  });
  const order = (pattern: string) => pattern.split("/").filter(Boolean).map((segment) => (segment.includes("...") ? "2" : isOpen(segment) ? "1" : "0")).join("");
  return fits.sort((a, b) => order(a).localeCompare(order(b)))[0] ?? null;
}

/** Null for what isn't a use: a page that the browser gets ahead of time, a picture, a search while typing, or an address that isn't ours. */
export function usagePoint(request: Request, status: number, ms: number, routes: AppRoutes): UsagePoint | null {
  const { headers, method } = request;
  const path = new URL(request.url).pathname.replace(/\.rsc$/, "");
  const reads = method === "GET";
  if (reads && (headers.get("next-router-prefetch") || /prefetch/.test(headers.get("sec-purpose") ?? headers.get("purpose") ?? ""))) return null;
  if (!reads && ["HEAD", "OPTIONS"].includes(method)) return null;
  const route = patternOf(path, reads ? routes.pages : [...routes.handlers, ...routes.pages]);
  if (!route) return null;
  return { route, kind: reads ? "page" : "action", method, result: status >= 500 ? "failed" : status >= 400 ? "refused" : status >= 300 ? "sent on" : "ok", ms: Math.max(0, Math.round(ms)) };
}

/** Counts one request. A count that can't be written never gets in the way of the answer. */
export function countUse(sink: unknown, request: Request, status: number, ms: number, routes: AppRoutes): void {
  if (!sink || typeof (sink as UsageSink).writeDataPoint !== "function") return;
  try {
    const point = usagePoint(request, status, ms, routes);
    // The index is what Cloudflare samples by, and it takes 96 bytes.
    if (point) (sink as UsageSink).writeDataPoint({ indexes: [point.route.slice(0, 96)], blobs: [point.route, point.kind, point.method, point.result], doubles: [point.ms] });
  } catch {
    // Nothing to do: it's only a count.
  }
}

/** Counts one check of a feature flag, as on or off. It never says for whom. `readCounts` leaves these out by their kind. */
export function countFlag(sink: unknown, key: string, on: boolean): void {
  if (!sink || typeof (sink as UsageSink).writeDataPoint !== "function") return;
  try {
    (sink as UsageSink).writeDataPoint({ indexes: [key.slice(0, 96)], blobs: [key, FLAG_KIND, "", on ? "on" : "off"], doubles: [0] });
  } catch {
    // Nothing to do: it's only a count.
  }
}
