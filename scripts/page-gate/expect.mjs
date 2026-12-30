// Vocabulary for expectations (scripts/page-gate/expectations.mjs). Each entry
// says what one viewer should get from one route: a page that loads, a refusal
// with a specific HTTP status, a redirect, or a deliberate skip with a reason.

export const VIEWER_IDS = ["signed-out", "fellow", "partner", "staff"];

/** The page loads: HTTP 200, no redirect, no not-found page. */
export const page = () => ({ kind: "page" });

/** The first response is this status (a refusal, or a 404 for a hidden profile). */
export const status = (code) => ({ kind: "status", code });

/** The first response is a 3xx whose path is `to`, and the target then loads. With `code`, the target refuses this viewer with exactly that status. */
export const redirect = (to, code = null) => ({ kind: "redirect", to, code });

/** Not checked for this viewer. The reason is printed in the report. */
export const skip = (reason) => ({ kind: "skip", reason });

/** The same expectation for all viewers. */
export const everyone = (expectation) => Object.fromEntries(VIEWER_IDS.map((id) => [id, expectation]));

/** Key for expectations about URLs that match no route (the not-found page). */
export const UNKNOWN_URL = "(unknown URL)";

export const ALL_COMBOS = ["desktop-light", "desktop-dark", "mobile-light", "mobile-dark"];
