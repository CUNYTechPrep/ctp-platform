# Page-error gate in the production build, with Playwright against the built Worker

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

`pnpm build` ran `vite build` only. It passed whenever the bundler exited 0, so a
page that throws while rendering, logs a console error, fails to hydrate, or
answers 500 still shipped. The bundler cannot see any of that: these failures
happen in the browser, or in the Worker at request time.

The platform runs on Cloudflare Workers through vinext ([Next.js App Router API via vinext on Cloudflare Workers](2026-12-19-vinext-on-cloudflare-workers.md)), so the only
faithful test is the built Worker, served the same way `pnpm start` serves it
(`wrangler dev` on `dist/server/wrangler.json`). Pages depend on the database,
on Better Auth sessions and on the role rules ([GitHub and magic-link sign-in with Better Auth, roles from invitations](2026-12-19-github-and-magic-link-sign-in.md), `docs/auth.md`), so the
check must sign in as real viewers, not only fetch the HTML.

The gate must run in CI without GitHub or email. The local Postgres already has
seeded viewers (`prisma/seed.ts`).

## Decision

`pnpm build` runs `vite build` and then `scripts/verify-pages.mjs`, a gate that:

- starts the built Worker on a free port and stops it (its whole process group)
  on every exit path;
- visits every page discovered under `app/` in Playwright's Chromium, as four
  viewers (signed out, guest, a platform user, staff), at desktop and mobile
  widths in light and dark themes where the expectation asks for it;
- checks every route handler's status code for each viewer;
- fails on console errors, hydration errors, uncaught page errors, failed or
  HTTP-error requests, requests to other origins, the error boundary, the
  not-found page where a page was expected, and statuses or redirects that
  differ from an explicit expectation per route and viewer.

Signed-in viewers get **test sessions**: the gate inserts a `sessions` row for a
seeded user and signs the cookie with `BETTER_AUTH_SECRET`, the way Better Auth
does. It only runs against a local database.

The expectation tables must cover every route, and the gate fails when they do
not, so a new page cannot ship unchecked.

`pnpm build:bundle` keeps the bare bundle for iteration. `pnpm run deploy` builds
through `pnpm build` and deploys with `vinext-cloudflare deploy --skip-build`, so
it never deploys an unchecked bundle.

Playwright is pinned to 1.63.0 in devDependencies, the version that matches the
Chromium build installed in CI (`playwright install chromium`).

## Consequences

### Positive

- A page that breaks in the browser or at request time fails the build, with the
  route, viewer, viewport and reason in the report.
- Refusals are tested: a guest on `/admin` must get 403, a hidden profile 404,
  a signed-out visitor a redirect. A refusal that stops happening fails the gate.
- The same check runs locally and in CI, with the same report.
- Sessions use the real cookie format and the real session table, so the role
  checks and the proxy run as they do for a signed-in user.

### Negative

- `pnpm build` needs local Postgres with the seed loaded and a Chromium install.
  Without them the build fails with a message that names the fix. There is no
  silent skip.
- The build takes about 35 s longer (about 36 s for 136 checks on the current app).
- The test sessions write rows to the local database. Anyone who points
  `DATABASE_URL` at a shared database loses that guarantee, so the gate refuses
  non-local hosts.
- The gate depends on `BETTER_AUTH_SECRET` being the same for the test and the
  Worker. It reads it from `.dev.vars`, the same file the Worker reads.
- Expectations are maintained by hand. A new page must come with an entry; the
  build fails until it has one.

### Follow-ups

- Step 7 (Storybook component tests and accessibility checks) builds on the same
  Playwright and Vitest setup.
- A dedicated test account per viewer (instead of the seeded users) would decouple
  the gate from seed data changes. Not needed while the seed is stable.
- Exercise the real magic-link sign-in in the gate, if the rate limits can be
  handled (5 requests per address per 15 minutes).

## Alternatives considered

- **Playwright Test (`@playwright/test`) as the runner.** It would give fixtures
  and reporters, but the gate needs one ordered pass over a generated matrix,
  custom reports and process control for the Worker. A plain `playwright` library
  call keeps the code small and reviewable.
- **Gate as a separate CI job only.** Easier to run, but a developer's `pnpm build`
  would still pass on a broken page, which is the failure this step is meant to
  stop.
- **Server-side HTTP checks only (`fetch` each route).** Cannot see console errors,
  hydration problems or client-side error boundaries, and cannot sign in with the
  browser's cookie handling.
- **Sign in through magic links and the dev outbox for every viewer.** Exercises
  more of the real flow, but the rate limit (5 per address per 15 minutes) would
  block repeated local runs, and staff cannot use magic links at all (GitHub only).
- **Fixture routes inside the real `app/`, gated by an environment variable.**
  Risks shipping test pages. The self-test instead builds a copy of the repo with
  the fixtures added.
- **Storybook test runner for pages.** Storybook covers components (step 7); it
  does not run the Worker, sessions or the role rules.
