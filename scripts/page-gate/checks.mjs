// Pure rules for the page-error gate: which console messages fail, and how an
// observed navigation or API response compares with its expectation. No I/O,
// so the rules are unit-tested in checks.test.mjs.

/** React hydration problems, in development text and in production error codes. */
export const HYDRATION_PATTERN = /hydrat|Minified React error #(418|419|423|425)\b|Text content does not match/i;

/** Browser noise for a failed request. Failed requests are reported from the response and requestfailed events instead. */
const RESOURCE_NOISE = /^Failed to load resource:/;

const isRedirect = (status) => status >= 300 && status < 400;

/** One console message, or null when it does not fail the gate. */
export function classifyConsole({ type, text }) {
  if (RESOURCE_NOISE.test(text)) return null;
  // Only errors and warnings can be hydration problems. An info or log line that mentions hydration is not a failure.
  if ((type === "error" || type === "warning") && HYDRATION_PATTERN.test(text)) return { kind: "hydration", text };
  if (type === "error") return { kind: "console error", text };
  if (type === "warning" && text.startsWith("Warning:")) return { kind: "react warning", text };
  return null;
}

/** An uncaught page error, classified as a hydration error when its text says so. */
export function classifyPageError(message) {
  return HYDRATION_PATTERN.test(message) ? `hydration error: ${message}` : `uncaught page error: ${message}`;
}

/** Every answer asks search engines not to list it (lib/robots.ts). */
const listed = (robots) => !/\bnoindex\b/.test(robots ?? "");

function pathOf(location) {
  return new URL(location, "http://gate.invalid").pathname;
}

/** Reasons the document navigation does not match the expectation. */
export function navigationReasons(expect, obs) {
  const [first] = obs.navigations;
  const seen = first ? first.status : obs.finalStatus;
  const redirectedTo = first && isRedirect(first.status) ? first.location : null;

  switch (expect.kind) {
    case "page": {
      if (redirectedTo) return [`expected HTTP 200, got a redirect (${first.status}) to ${redirectedTo}`];
      if (obs.finalStatus !== 200) return [`expected HTTP 200, got ${obs.finalStatus}`];
      return [];
    }
    case "status": {
      if (redirectedTo) return [`expected HTTP ${expect.code}, got a redirect (${first.status}) to ${redirectedTo}`];
      if (seen !== expect.code) return [`expected HTTP ${expect.code}, got ${seen}`];
      return [];
    }
    case "redirect": {
      if (!redirectedTo) return [`expected a redirect to ${expect.to}, got HTTP ${seen}`];
      if (pathOf(redirectedTo) !== expect.to) return [`expected a redirect to ${expect.to}, got ${redirectedTo}`];
      if (expect.code && obs.finalStatus !== expect.code) return [`expected HTTP ${expect.code} from redirect target ${expect.to}, got ${obs.finalStatus}`];
      if (!expect.code && (obs.finalStatus === null || obs.finalStatus >= 400)) return [`redirect target ${expect.to} answered HTTP ${obs.finalStatus}`];
      return [];
    }
    default:
      return [`no navigation expectation for kind "${expect.kind}"`];
  }
}

/**
 * Document navigations after the page has loaded (after the first non-redirect
 * response). A later navigation that answers with an HTTP error fails the visit,
 * even when the page first loaded with 200.
 */
export function lateNavigationReasons(obs) {
  const loadIndex = obs.navigations.findIndex((nav) => !isRedirect(nav.status));
  if (loadIndex < 0) return [];
  return obs.navigations
    .slice(loadIndex + 1)
    .filter((nav) => nav.status >= 400)
    .map((nav) => `navigated during load to HTTP ${nav.status}: ${nav.url}`);
}

/** Reasons a page visit fails. `obs` comes from browse.mjs; `scheme` is light or dark. */
export function judgePage({ expect, scheme, obs }) {
  const reasons = [];
  if (obs.error) reasons.push(`page did not load: ${obs.error}`);
  if (!obs.error) {
    reasons.push(...navigationReasons(expect, obs));
    reasons.push(...lateNavigationReasons(obs));
    for (const nav of obs.navigations) if (listed(nav.robots)) reasons.push(`no X-Robots-Tag: noindex on ${nav.url}`);
  }

  for (const entry of obs.console) {
    const c = classifyConsole(entry);
    if (c) reasons.push(`${c.kind}: ${c.text}`);
  }
  for (const message of obs.pageErrors) reasons.push(classifyPageError(message));
  for (const failure of obs.failedRequests) reasons.push(`failed request: ${failure}`);
  for (const response of obs.badResponses) reasons.push(`unexpected HTTP ${response}`);
  for (const url of obs.externalRequests) {
    reasons.push(`request to another origin (pages must not depend on external hosts): ${url}`);
  }

  if (obs.dom) {
    if (obs.dom.errorBoundary) reasons.push("error boundary rendered ([data-error-boundary])");
    const expectsNotFound = expect.code === 404;
    if (obs.dom.notFound && !expectsNotFound) {
      reasons.push("not-found page rendered ([data-not-found]) where a real page was expected");
    }
    if (scheme === "dark" && !obs.dom.dark) reasons.push("theme not applied: expected the dark class on <html>");
    if (scheme === "light" && obs.dom.dark) reasons.push("theme not applied: expected light, found the dark class on <html>");
  }
  return { ok: reasons.length === 0, reasons };
}

/** Reasons an API response does not match the expectation. */
export function judgeApi({ expect, status, error, robots }) {
  if (expect.kind === "skip") return { ok: true, reasons: [] };
  if (error) return { ok: false, reasons: [`request failed: ${error}`] };
  if (expect.kind !== "status") return { ok: false, reasons: [`API checks use status expectations, got "${expect.kind}"`] };
  if (status !== expect.code) return { ok: false, reasons: [`expected HTTP ${expect.code}, got ${status}`] };
  if (listed(robots)) return { ok: false, reasons: ["no X-Robots-Tag: noindex"] };
  return { ok: true, reasons: [] };
}
