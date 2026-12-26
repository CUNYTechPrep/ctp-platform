# Next.js App Router API via vinext on Cloudflare Workers

- **Status:** Accepted. The R2 binding is on since [Avatars in R2, served through the Worker under the profile visibility rule](2026-12-19-avatars-served-through-the-worker.md).
- **Date:** 2026-12-19

## Context

Fellows learn React and Next.js in the program, so the App Router API (file
routes, layouts, server components, `next/link`, `next/navigation`) is familiar
to them and to the employers they will join. The platform also runs on Cloudflare
and needs Cloudflare bindings directly: KV for auth rate limits, R2 for profile
avatars, and D1, Durable Objects and Queues later if features need them. The
platform is expected to cost little to run, so edge hosting matters.

Next.js itself is built for Node and Vercel. Running it on Workers needs an
adapter that translates between the two runtimes.

## Decision

We build the app with the Next.js App Router API, run on Vite through
[vinext](https://github.com/cloudflare/vinext) (1.x), and deploy the build as a
Cloudflare Worker. There is no `next` package in the project. `next/*` imports
are provided by vinext.

The reasons, in order of weight:

1. **Familiar API.** Fellows learn the App Router API they will meet at work.
2. **Native Workers target.** vinext runs the App Router on Workers without a
   separate adapter layer, and the Worker has direct access to Cloudflare
   bindings (`env.AUTH_KV`, `env.AVATARS` once R2 is set up, `DATABASE_URL`
   from the Worker env).
3. **Low cost at the edge.** The platform runs as a Worker, served from
   Cloudflare's network.

Evidence in the repo:

- `vite.config.ts` loads `vinext()` and `cloudflare()` from `@cloudflare/vite-plugin`.
- `wrangler.jsonc` sets `"main": "vinext/server/fetch-handler"`,
  `nodejs_compat`, the static assets binding `ASSETS`, and the `AUTH_KV`
  binding.
- `app/` uses `next/link`, `next/navigation` and `next/headers`-style imports,
  which vinext resolves.

## Consequences

### Positive

- Fellows write the App Router code they will see elsewhere.
- One build produces the client bundle, the RSC and SSR output, and the Worker
  config in `dist/`.
- Bindings are read from the Worker `env`, through `lib/` helpers (for example
  `lib/env.ts` and `lib/db.ts`).

### Negative

- vinext is young (1.x). It follows the Next.js API, not its implementation, so
  some Next.js features, behaviours and edge cases may differ or be missing.
  Check vinext's behaviour before assuming a Next.js feature works.
- Running the app locally means running the Worker bundle. `pnpm dev` is the
  Vite dev server. `pnpm start` runs the built Worker with `wrangler dev`.
  `vinext start` is not used: it cannot serve Worker builds (it fails on the
  `cloudflare:workers` import).
- Code runs on Workers, not Node. Config is read through the `lib/` helpers,
  which take values from the Worker `env` and fall back to `process.env` only in
  Node scripts and tests. The Prisma client is created per request (see
  `docs/data-model.md`). Node-only packages need checking before they are used.
- Deploying uses vinext's own command (`vinext-cloudflare deploy`, run by
  `pnpm run deploy`), not `wrangler deploy` alone.

### Follow-ups

- Re-check the vinext version (`package.json`, currently `^1.4.9`) at each
  upgrade, and read its changelog for App Router gaps.
- Pin `compatibility_date` in `wrangler.jsonc` deliberately, not by habit.
- The R2 `AVATARS` binding is still commented out in `wrangler.jsonc` (profiles
  step).

## Alternatives considered

- **Next.js on Vercel.** The most direct match for the App Router API, with the
  least setup. Rejected because the platform's bindings and edge hosting are on
  Cloudflare, and running two hosts splits configuration and cost.
- **Next.js on Workers via OpenNext.** Keeps the Next.js runtime and uses an
  adapter to target Workers. Rejected because the adapter sits between the app
  and the runtime, which adds a layer to debug and to keep in step with Next.js
  releases.
- **Remix or React Router on Workers.** Good Workers support and a similar model
  to the App Router. Rejected because fellows learn the App Router API, and
  switching frameworks would teach a different API from the one they will use
  at work.
