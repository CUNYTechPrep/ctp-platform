# Page-error gate

`pnpm build` does not pass just because the bundler exits 0. After `vite build`,
it starts the built Worker (the same bundle `pnpm start` runs), visits every page
in Chromium as each kind of viewer, and fails the build on real page errors. The
decision is in [Page-error gate in the production build, with Playwright against the built Worker](adr/2026-12-19-page-error-gate-in-the-build.md).

```
pnpm build            vite build, then the gate (what CI and deploy run)
pnpm build:bundle     vite build only (no gate; see "When the bundle alone is enough")
pnpm verify:pages     the gate alone, against the existing dist/ (no rebuild)
pnpm verify:pages:selftest   the gate against deliberately broken fixture pages
```

Code: `scripts/verify-pages.mjs` (CLI) and `scripts/page-gate/` (the rest).

## What it checks

For every page, viewer and viewport/theme, the gate fails on any of these:

| Failure | Reason text in the report |
| --- | --- |
| A console error | `console error: ...` |
| A hydration error or React warning (in development or production text) | `hydration error: ...`, `react warning: ...` |
| An uncaught page error (`pageerror`) | `uncaught page error: ...` |
| A request that fails at the network level | `failed request: GET <url> (<reason>)` |
| An HTTP error from a request the page makes (for example an image) | `unexpected HTTP 500 for GET <url>` |
| A request to another origin (pages must not depend on external hosts) | `request to another origin ...` |
| The error boundary is on screen (`[data-error-boundary]`) | `error boundary rendered ...` |
| The not-found page is on screen (`[data-not-found]`) where a real page was expected | `not-found page rendered ...` |
| The status or redirect differs from the expectation | `expected HTTP 403, got 200`, `expected a redirect to /sign-in, got ...` |
| The page did not load at all | `page did not load: ...` |
| The theme did not apply (dark class on `<html>`) | `theme not applied: ...` |
| Axe finds an accessibility problem on the page | `accessibility (heading-order): ...`, `accessibility (color-contrast, in the dark): ...` |

Console warnings that are not React warnings are not failures. Browser messages
of the form `Failed to load resource` are not counted from the console, because
the failed or HTTP-error request is reported from its own event. That way one
broken request gives one reason, and a refused page (a 403 or 404 the test
expects) does not fail on the browser's own message.

Route handlers under `app/api` are not visited as pages. Each one is called
with each viewer's session, and its status code is checked against the
expectation.

### Accessibility

The gate runs axe on the whole page (`scripts/page-gate/axe.mjs`), with every rule that's on by default, as the
[stories](storybook.md) do on each part of one. It finds what only shows on a whole page: a heading that skips a
level, two landmarks with one name, a wide table that the keyboard can't scroll on a phone, or a colour on a background that no story has.

- **Once for each variant of a page,** as a fellow if a fellow may open it. Otherwise as the first of staff, partner and signed out who may (`markForAxe` in `discover.mjs`).
- **In the light, and then the colours again in the dark,** on the same open page.
- **Not inside a frame,** like the one that runs a fellow's code, and not what's closed, like a menu or a dialog. The stories open those.
- **Only what axe is sure of.** It can't tell for words on a picture or a gradient, or in exactly the colour behind them.
- **Fix the page rather than switching a rule off.** The reason in the report names the rule, the element and why.

### A whole class at once

Last, the gate asks for one homework problem 45 times at the same moment, as the
seeded fellow. All 45 answers have to be HTTP 200 with the problem in the HTML
(`scripts/page-gate/crowd.mjs`). It finds pages that fail when many people ask at
once. It doesn't count database connections (`lib/db-connections.test.ts` does),
and it doesn't run the page in a browser, which the checks above do. The usual cause
of a failure is in [data-model.md](data-model.md#per-request-client-rule-workers).

## How routes and viewers are found

**Routes** are discovered from `app/` on every run:

- every `page.tsx` is a page; every `route.ts` is a route handler, and its
  exported methods (`GET`, `POST`, `PUT`, `DELETE`, ...) are read from the file;
- `(group)` folders do not add a URL segment; `_private` and `@slot` folders are
  skipped, as the App Router does;
- dynamic segments (`[slug]`, `[...key]`) are matched against the concrete
  paths in the expectations, so a dynamic route is tested with real seeded data.

**Viewers** are the four in `scripts/page-gate/config.mjs`:

| Viewer | Who | How the gate signs in |
| --- | --- | --- |
| `signed-out` | no cookie | nothing |
| `fellow` (platform user) | `maya.okafor@example.com` (seed) | test session, see below |
| `partner` (EPL partner) | `tomas.reyes@example.com` (seed) | test session |
| `staff` | `carlos.benitez@example.com` (seed) | test session |

Viewport and theme combinations (`desktop-light`, `desktop-dark`, `mobile-light`,
`mobile-dark`; 1280x800 and 390x844) are set per expectation with `matrix`. The
default is `desktop-light` only; the pages where the theme or narrow layout
matters list more.

## Test sessions (test-only sign-in)

Signing in with GitHub or a magic link needs GitHub or email, and magic links
are rate-limited, so the gate does not use either. For each signed-in viewer it:

1. inserts a row in `sessions` for the seeded user, with a fresh random token and
   `userAgent = 'ctp-page-gate'`;
2. builds the cookie Better Auth would set: the token plus an HMAC-SHA256
   signature made with `BETTER_AUTH_SECRET` (`signedSessionCookie` in
   `scripts/page-gate/database.mjs`);
3. deletes its own sessions at the end of the run. A killed run leaves its
   sessions in place until they expire (one hour). A later run, at its start,
   deletes only the gate sessions that have already expired; sessions that have
   not expired yet are left alone, since they may belong to a run still going.

If the teardown delete fails, the gate fails: the report has a cleanup entry
with the number of rows that were not deleted (never a token), and the verdict
is `PAGE GATE FAILED`, even when every page passed. Every row is tried first.
If the run also failed during setup, the setup error is reported with the
cleanup message added. The rows stay until they expire, within an hour, and a
later run removes them once they have expired.

Guards:

- the gate refuses to start unless `DATABASE_URL` points at `localhost`,
  `127.0.0.1` or `::1`;
- it needs the seeded viewers and profiles (`pnpm db:seed`). When they are
  missing, it says so and stops before starting the Worker;
- the secret comes from `.env`/`.dev.vars` (or the environment in CI), and is
  never printed.
- the Worker gets the run's `DATABASE_URL` and `BETTER_AUTH_SECRET` (the values
  the gate used) through a temporary file, mode 0600 in a new directory, that is
  deleted once the Worker has started. They are not on the `wrangler` command line.

Sign-in itself (GitHub callback, magic-link verify, the policy) is covered by the
tests in `lib/auth/`, not by the gate.

## Expectations

`scripts/page-gate/expectations.mjs` holds two tables:

- `PAGES`: keyed by route pattern (`"/people/[id]"`). Each entry has
  `variants`: concrete URLs with the expectation for each viewer.
- `APIS`: one entry per route handler method, with a concrete path and the
  expected status for each viewer.

The kinds of expectation (`scripts/page-gate/expect.mjs`):

| Helper | Meaning |
| --- | --- |
| `page()` | HTTP 200, no redirect, no not-found page |
| `status(code)` | the first response has this status (a refusal such as 403, or a hidden profile's 404) |
| `redirect(to)` | the first response is a 3xx to `to` (path only), and the target loads |
| `skip(reason)` | not checked for this viewer; the reason is printed in the report |
| `everyone(e)` | the same expectation for all four viewers |

Example, a staff-only page:

```js
"/admin/people": {
  variants: [{
    name: "admin home",
    path: "/admin/people",
    expect: {
      "signed-out": redirect("/sign-in"),  // proxy.ts sends signed-out visitors to sign-in
      fellow: status(403),                 // requireRole() answers 403
      staff: page(),
    },
  }],
},
```

### Adding an expectation for a new route

The gate fails until every route has one. That is deliberate: a new page should
say who may see it.

1. Add the page under `app/` as usual. Run `pnpm build`. The build fails and
   names the route: `page /new/thing (app/new/thing/page.tsx) has no expectation`.
2. Add an entry to `PAGES` (or an API check to `APIS`) with the path, and an
   expectation for each of the four viewers. Use `everyone(page())` for a public
   page. Add `matrix` if the page needs a theme or width beyond the default.
3. For a dynamic route, add one variant per case that matters (a public profile,
   a hidden one, ...). Use seeded profiles (`PROFILES` in `config.mjs`); if the seed lacks one, add it to
   `prisma/seed.ts` first and to `REQUIRED_PROFILES` in `config.mjs`.
4. If a route is intentionally not checked for one viewer (for example it would
   change data), use `skip("reason")`. Skips are listed in the report, so they
   stay visible.

A removed or renamed page also fails the gate until its entry is removed, so the
tables cannot drift from `app/`.

Expectations describe what the page should do, so do not change one just to
make a failure go away. If a refusal is supposed to be a 404 (hidden) and the
page returns 403, the page is wrong (see `docs/profiles.md`, "Why a hidden
profile answers 404, not 403").

## Reading the report

Each run writes four things to `page-gate-report/` (git-ignored):

- `report.txt`: a line per check, then the failures with their reasons and a
  screenshot path, then the skipped checks, then a one-line verdict.
- `report.json`: the same results with the viewers and viewports, for scripts.
- `screenshots/`: a full-page screenshot of every failing page visit.
- `worker.log`: the output of the Worker that was tested. Its wrangler telemetry
  messages are harmless.

Example of a failure (from a real break-and-revert: a `<img>` to a missing file
on `/sign-in/check-email`):

```
FAILURES
  FAIL /sign-in/check-email [check email] viewer=fellow desktop-light /sign-in/check-email
       - unexpected HTTP 404 for GET http://127.0.0.1:42691/gate-break-missing.png
       screenshot: .../page-gate-report/screenshots/sign-in-check-email-check-email-fellow-desktop-light.png
```

The report prints `FAIL`, `PASS` or `SKIP` for every route, variant, viewer and
viewport/theme, so a reviewer can see the whole matrix, not only the failures.

In CI, `page-gate-report/` is uploaded as the `page-gate-report` artifact when a
step fails.

## Running it locally

Prerequisites: local Postgres with the migrations applied and the seed loaded
(`pnpm db:migrate`, `pnpm db:seed`), `.env` and `.dev.vars` (see
`docs/data-model.md`), and Chromium for Playwright:

```bash
pnpm exec playwright install chromium   # once per Playwright version
pnpm build                              # gate runs at the end
pnpm verify:pages                       # gate only, on the existing dist/
pnpm verify:pages --only /people        # checks whose route, name or path contain the text
pnpm verify:pages --part 2/3            # the second of three parts, as CI does
pnpm verify:pages --concurrency 2       # fewer browser contexts at once (default 4)
```

Environment variables come from `.env` and `.dev.vars`, read by the gate
scripts (`scripts/page-gate/env.mjs`, shared by `verify:pages` and the
self-test). A variable already set in the shell wins. Between the two files,
the first non-empty value wins, so an empty `BETTER_AUTH_SECRET=` in `.env` does
not hide the value in `.dev.vars`.

Environment:

| Variable | Purpose |
| --- | --- |
| `PAGE_GATE_CHROMIUM` | Path to a Chromium binary, if Playwright's own is not installed. |
| `PAGE_GATE_CONCURRENCY` | Default for `--concurrency`. |

A run opens about 1,500 pages (December 2026), which takes 12 minutes on one of GitHub's computers. The gate needs
`dist/` to be newer than the sources under `app/`, `lib/`, `components/`, `content/`, `worker/`,
`public/` and `proxy.ts`. It refuses to run otherwise, so a stale bundle cannot pass.

Failures that stop the gate before any check (bad expectations, no seed, no
database, no Chromium, a Worker that does not start) print
`page-error gate could not run: ...` and exit 1. The Worker log tail is included.

## When the bundle alone is enough

`pnpm build:bundle` runs `vite build` and nothing else. It is acceptable when you
are iterating on the build itself (config, plugins, bundle layout) and the gate
will run before the change is merged. It is not acceptable for a release, for
`pnpm run deploy`, or for a change to a page, a route or a role rule: those need
`pnpm build` (or `pnpm build:bundle` followed by `pnpm verify:pages`). The deploy
script runs `pnpm build` and then deploys the result with `--skip-build`, so it
never deploys a bundle the gate has not seen.

Limitation: the gate does not pin the bundle. Nothing records a hash of `dist/`
when the gate passes, so the check is only as strong as the order of commands.
Between the gate and the upload, `dist/` is not locked: a second `pnpm build`
(another worktree or terminal) or a direct `vinext-cloudflare deploy --skip-build`
after a rebuild would ship output the gate has not seen. Deploy with
`pnpm run deploy` only, and do not build in the same checkout while it runs.
A recorded hash checked by the deploy script would close this gap; it was not
added because the deploy script already builds and gates immediately before the
upload.

## Self-test

`pnpm verify:pages:selftest` proves that the gate fails for each kind of error,
using pages that exist only in the test:

1. copies the repo into `.gate-selftest/repo` (git-ignored; `node_modules` is
   linked);
2. adds the fixture pages in `scripts/page-gate/fixtures/app/` to the copy;
3. builds the copy and runs the gate on it, with the expectations in
   `fixtures/cases.mjs`.

The real `app/` is not changed, and the fixtures never reach the real build.

| Fixture | Breaks | Expected reason |
| --- | --- | --- |
| `gate-fixture/control` | nothing (control) | passes for every viewer |
| `gate-fixture/render-throw` | throws during a client render | uncaught page error or error boundary |
| `gate-fixture/console-error` | `console.error` after mount | `console error: gate fixture ...` |
| `gate-fixture/hydration` | server and browser render differ | hydration error (`Minified React error #418`) |
| `gate-fixture/failed-request` | an image on a closed port | `failed request: GET http://127.0.0.1:59998/... (net::ERR_CONNECTION_REFUSED)` |
| `gate-fixture/server-500` | the page throws on the server | HTTP 500 or error boundary |
| `gate-fixture/subresource-500` | an image the API answers with 500 | `unexpected HTTP 500 for GET ...` |
| `gate-fixture/accessibility` | a heading skips a level, and a colour can't be read in the dark | `accessibility (heading-order)` and `accessibility (color-contrast, in the dark)` |
| `gate-fixture/refused` | no role check where one is expected | `expected HTTP 403, got 200` and a redirect expectation that is not met |
| `gate-fixture/not-found` | calls `notFound()` | not-found page rendered where a page was expected |
| `api/gate-fixture/broken` | returns 500 | `expected HTTP 200, got 500` |

The script prints one PASS/FAIL line per case, and exits 1 if any case does not
produce its reason. It takes three to four minutes in CI, most of it the separate build of
the copy. The gate's full report for the self-test is in
`page-gate-report/selftest/`.

Unit tests for the rules (`checks.mjs`) and for route discovery and expectation
coverage (`discover.mjs`) run with `pnpm test`.

## Real break-and-revert

Besides the self-test, a page was broken on purpose and `pnpm build` was run
(`exit 1`, with the report above), and then the change was reverted and the
build run again (`exit 0`, 133 passed, 0 failed, 3 skipped).

## CI

The gate runs in three parts there, side by side, and the self-test is a part of its own
([tests.md](tests.md#on-github)). Each part builds the bundle and then runs
`pnpm verify:pages --part 1/3`, and so on. Every check is in exactly one part (`takePart` in
`scripts/page-gate/discover.mjs`, with a test). The CI config writes `.env` and `.dev.vars` with a
secret generated in the run (`openssl rand`); nothing secret is committed.

## Limits

- The gate uses seeded data only. A page that works for the seed but fails for
  an unusual profile (empty fields, very long text) is not found by it.
- It does not check looks or focus order, and axe finds only some of what can be wrong for
  somebody with a screen reader or a keyboard. What's behind a click is checked by the story
  tests (`docs/storybook.md`). Pixel-level visual checks are not done.
- Route handlers are checked for status codes with fixed inputs (empty bodies,
  unknown ids). Mutating routes are not called with valid data; the tests in
  `lib/` do that.
- GitHub sign-in and magic-link sign-in are not run by the gate (see "Test
  sessions").
