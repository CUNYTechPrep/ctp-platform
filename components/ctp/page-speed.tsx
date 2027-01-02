"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** In milliseconds. What a browser can't measure is left out. */
type Times = { firstContent?: number; mainContent?: number; response?: number };

const LONGEST_MS = 60_000;
/** One in fifty clicks may be slower than the one we send. That's how Interaction to Next Paint counts, so one hiccup in a long visit doesn't decide it. */
const CLICKS_FOR_EACH = 50;
const MOST_KEPT = 10;

/** The pattern of the page, like /people/[id]. The Worker says it in a header, and only where it counts. */
const patternFromServer = () => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.serverTiming?.find(({ name }) => name === "page")?.description;

/** A page that opened in a tab nobody looked at paints late, and that says nothing about the page. */
const wasHidden = () => document.visibilityState === "hidden" || performance.getEntriesByType("visibility-state").some(({ name }) => name === "hidden");

/** Starts measuring. What it gives back stops, and has the times so far. */
function measure(): () => Times {
  const stops: (() => void)[] = [];
  const watch = (type: string, see: (entries: PerformanceEntry[]) => void) => {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) return;
    const observer = new PerformanceObserver((list) => see(list.getEntries()));
    // `buffered` also gives what happened before this script ran. 16 is the shortest that a browser can go.
    observer.observe({ type, buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
    stops.push(() => {
      see(observer.takeRecords());
      observer.disconnect();
    });
  };

  // The browser names a bigger one each time, until someone scrolls, clicks or types.
  let mainContent: number | undefined;
  watch("largest-contentful-paint", (entries) => (mainContent = entries.at(-1)?.startTime ?? mainContent));

  // One click is a few events with the same id. Only the slowest clicks matter, so it doesn't keep the others.
  const slowest = new Map<number, number>();
  const seeEvents = (entries: PerformanceEntry[]) => {
    for (const entry of entries) {
      const { interactionId: id = 0, entryType, duration } = entry as PerformanceEntry & { interactionId?: number };
      if (!id && entryType !== "first-input") continue;
      slowest.set(id, Math.max(slowest.get(id) ?? 0, duration));
      if (slowest.size > MOST_KEPT) slowest.delete([...slowest].sort(([, a], [, b]) => a - b)[0]![0]);
    }
  };
  watch("event", seeEvents);
  // This one is there however fast it was.
  watch("first-input", seeEvents);

  return () => {
    for (const stop of stops) stop();
    const clicks = (performance as { interactionCount?: number }).interactionCount ?? slowest.size;
    const times = {
      firstContent: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
      mainContent,
      response: [...slowest.values()].sort((a, b) => b - a)[Math.min(slowest.size - 1, Math.floor(clicks / CLICKS_FOR_EACH))],
    };
    return Object.fromEntries(Object.entries(times).flatMap(([name, ms]) => (ms === undefined || ms > LONGEST_MS ? [] : [[name, Math.round(ms)]])));
  };
}

/** Measures the page that just opened, and sends the times once, when someone leaves it. */
function sendOnce(page: string): () => void {
  const finish = measure();
  let sent = false;
  const send = () => {
    if (sent) return;
    sent = true;
    document.removeEventListener("visibilitychange", whenHidden);
    const times = finish();
    if (Object.keys(times).length === 0) return;
    // Without the cookie, so nothing says whose it is. `keepalive` lets it finish when the page closes.
    void fetch("/api/page-speed", { method: "POST", credentials: "omit", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page, ...times }) }).catch(() => {});
  };
  const whenHidden = () => {
    if (document.visibilityState === "hidden") send();
  };
  document.addEventListener("visibilitychange", whenHidden);
  return send;
}

/**
 * Sends how long this page took in the browser, without who it was (docs/observability.md#how-long-pages-take-in-the-browser).
 * It's in the root layout, so it stays when someone opens another page with a link. That ends what it measures, because a
 * browser only measures a page that it loads from the start.
 */
export function PageSpeed() {
  const pathname = usePathname();
  const first = useRef<{ pathname: string; send: () => void } | null>(null);
  useEffect(() => {
    if (first.current) {
      if (first.current.pathname !== pathname) first.current.send();
      return;
    }
    const page = wasHidden() ? undefined : patternFromServer();
    first.current = { pathname, send: page ? sendOnce(page) : () => {} };
  }, [pathname]);
  return null;
}
