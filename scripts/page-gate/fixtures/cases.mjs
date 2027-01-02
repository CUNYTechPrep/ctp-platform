// Expectations for the self-test (selftest.mjs). The fixture pages under
// fixtures/app are copied into a temporary build of the app; they never ship.
// Each case says which failure reason the gate must report for that fixture.

import { everyone, page, redirect, status } from "../expect.mjs";

const pageEntry = (path, expect = everyone(page())) => ({ variants: [{ name: path, path, expect }] });

export const FIXTURE_PAGES = {
  "/gate-fixture/control": pageEntry("/gate-fixture/control"),
  "/gate-fixture/render-throw": pageEntry("/gate-fixture/render-throw"),
  "/gate-fixture/console-error": pageEntry("/gate-fixture/console-error"),
  "/gate-fixture/hydration": pageEntry("/gate-fixture/hydration"),
  "/gate-fixture/failed-request": pageEntry("/gate-fixture/failed-request"),
  "/gate-fixture/server-500": pageEntry("/gate-fixture/server-500"),
  "/gate-fixture/subresource-500": pageEntry("/gate-fixture/subresource-500"),
  "/gate-fixture/not-found": pageEntry("/gate-fixture/not-found"),
  "/gate-fixture/accessibility": pageEntry("/gate-fixture/accessibility"),
  "/gate-fixture/refused": pageEntry("/gate-fixture/refused", {
    "signed-out": redirect("/sign-in"),
    fellow: status(403),
    staff: status(403),
    partner: status(403),
  }),
};

export const FIXTURE_APIS = [
  { route: "/api/gate-fixture/broken", method: "GET", path: "/api/gate-fixture/broken", expect: everyone(status(200)) },
];

/**
 * Each case: the route (or API route) it targets, whether it must pass, and
 * the failure text the gate must report for it.
 */
export const CASES = [
  { route: "/gate-fixture/control", pass: true, label: "clean page passes" },
  { route: "/gate-fixture/render-throw", reason: /uncaught page error|error boundary/, label: "render-time throw" },
  { route: "/gate-fixture/console-error", reason: /console error: gate fixture/, label: "console.error" },
  { route: "/gate-fixture/hydration", reason: /hydration error|hydration: /, label: "hydration mismatch" },
  { route: "/gate-fixture/failed-request", reason: /failed request: GET http:\/\/127\.0\.0\.1:59998/, label: "failed request" },
  { route: "/gate-fixture/server-500", reason: /HTTP 500|error boundary/, label: "500 from the page" },
  { route: "/gate-fixture/subresource-500", reason: /unexpected HTTP 500 for GET/, label: "500 from a request the page makes" },
  { route: "/gate-fixture/refused", reason: /expected HTTP 403, got 200|expected a redirect to \/sign-in, got HTTP 200/, label: "refused page that is not refused" },
  { route: "/gate-fixture/not-found", reason: /not-found page rendered/, label: "not-found page where a page was expected" },
  { route: "/gate-fixture/accessibility", reason: /accessibility \(heading-order\)/, label: "heading that skips a level" },
  { route: "/gate-fixture/accessibility", reason: /accessibility \(color-contrast, in the dark\)/, label: "colours that only fail in the dark" },
  { route: "/api/gate-fixture/broken", reason: /expected HTTP 200, got 500/, label: "route handler answers 500" },
];
