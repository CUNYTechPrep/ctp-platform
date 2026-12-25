# CTP Spring Platform

The CUNY Tech Prep spring platform: core (sign-in, roles, profiles, shared
schema), profiles, the directory, staff invitations and the design system. An
App Router app that builds and runs on Cloudflare Workers.

## Stack

- **Next.js App Router API on Vite** via [vinext](https://github.com/cloudflare/vinext) (1.4.x)
- **Cloudflare Workers** via `@cloudflare/vite-plugin` and `wrangler.jsonc`
- **TypeScript** with `strict: true`; `@/*` path alias
- **Tailwind CSS v4** via `@tailwindcss/vite`
- **pnpm** (see `packageManager`); Node 22

Postgres on Neon through Prisma 7 is set up: see `docs/data-model.md`.
Sign-in (GitHub and magic links, role policy) is set up: see `docs/auth.md`.
Profiles, the member directory, avatars (Cloudflare R2) and the staff invitation
admin are set up: see `docs/profiles.md`.
The page-error gate that runs in `pnpm build` is described in `docs/page-error-gate.md`.
Storybook stories (every component and the presentational parts of the pages) run as browser tests in light and dark, with accessibility checks and interaction tests: see `docs/storybook.md`.

Why the framework, UI kit, database and sign-in choices were made, and the
alternatives rejected: see the [architecture decision records](docs/adr/README.md).

## Requirements

- Node 22.19.0 or newer (matches `engines` in `package.json`)
- pnpm 10 (`corepack enable` or `npm i -g pnpm`)
- Chromium for the page-error gate, which `pnpm build` runs: `pnpm exec playwright install chromium`
  (CI uses `--with-deps`). See [docs/page-error-gate.md](docs/page-error-gate.md).

## Try it

`pnpm install`, then `pnpm local`. That starts the platform with its own Postgres
and made-up people, on your computer or in a GitHub Codespace: see [docs/local.md](docs/local.md).

## Setup

```bash
pnpm install
cp .env.example .env   # then set DATABASE_URL in .env (empty in the example); other values stay empty until later steps need them
```

The database steps (local Postgres, migrate, seed) are in
`docs/data-model.md`, "Running locally against Postgres".

## Scripts

| Command           | What it does                                                        |
| ----------------- | ------------------------------------------------------------------- |
| `pnpm local`      | Everything at once: Postgres, made-up people, build and start ([docs/local.md](docs/local.md)) |
| `pnpm dev`        | Vite dev server with HMR (vinext on Vite)                           |
| `pnpm build`      | Production build into `dist/`, then the page-error gate (fails the build on page errors) |
| `pnpm build:bundle` | `vite build` only, without the gate (not for releases; see the gate doc) |
| `pnpm verify:pages` | The page-error gate alone, on the existing `dist/`                 |
| `pnpm verify:pages:selftest` | Checks the gate catches each failure kind (fixture pages, never shipped) |
| `pnpm start`      | Run the built Worker locally with `wrangler dev` (needs a build)    |
| `pnpm preview`    | `pnpm build` then `pnpm start`                                      |
| `pnpm build:staging` / `build:production` | `vite build` for one deployed environment (`CLOUDFLARE_ENV`); CI uses these |
| `pnpm run deploy`     | `pnpm build` (with the gate), then deploy the top-level config with `vinext-cloudflare deploy --skip-build`. Staging and production deploy through CI ([docs/deploys.md](docs/deploys.md)) |
| `pnpm typecheck`  | `tsc --noEmit`                                                      |
| `pnpm lint`       | `oxlint --deny-warnings .`                                          |
| `pnpm types`      | Regenerate `worker-configuration.d.ts` from `wrangler.jsonc`        |
| `pnpm db:migrate` | Prisma migrate dev: apply migrations to `DATABASE_URL`               |
| `pnpm db:deploy`  | Prisma migrate deploy (no shadow database; use for Neon)            |
| `pnpm db:check`   | Fails if the database and `schema.prisma` differ ([docs/migrations.md](docs/migrations.md)) |
| `pnpm db:seed`    | Load fictional seed data (idempotent)                               |
| `pnpm db:generate` / `db:studio` | Regenerate the Prisma clients / open Prisma Studio          |
| `pnpm storybook`  | Storybook dev server on port 6006 (component and page stories)      |
| `pnpm build-storybook` | Static Storybook in `storybook-static/` (fails on story build errors) |
| `pnpm test`       | Vitest unit tests (`lib/`, `scripts/`), in a database of their own    |
| `pnpm test:stories` | Every story as a browser test, in light and dark, with axe and interactions |
| `pnpm test:all`   | `pnpm test`, then `pnpm test:stories`                               |

`vinext start` is not used: it cannot serve Cloudflare Worker builds (it fails
on the `cloudflare:workers` import). `wrangler dev` runs the same Worker bundle
that gets deployed.

## Cloudflare

- `wrangler.jsonc` sets the Worker name, `nodejs_compat`, and the static assets
  binding (`ASSETS`).
- `AUTH_KV` (KV namespace) is bound with a placeholder id for local use. Before
  deploying, create the namespace and paste its id (see `docs/auth.md`).
- `AVATARS` (R2 bucket `ctp-avatars`) is bound in `wrangler.jsonc`. `pnpm start`
  simulates it locally. Before the first deploy, create the bucket with
  `wrangler r2 bucket create ctp-avatars` (see `docs/profiles.md`).
- Deploy needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, or an
  interactive `wrangler login`.
- Staging and production are `env.staging` and `env.production` in
  `wrangler.jsonc`, each with its own Worker, KV namespace and R2 bucket. CI
  uploads a preview version per PR, deploys staging on every push to `main`,
  and deploys production by hand. Setup: [docs/deploys.md](docs/deploys.md).

## Layout

```
app/            App Router: layout, home, not-found, error boundary, sign-in, /me, /people, /directory, /admin, api/
stories/pages/  Storybook stories for page UI (components are stored beside them in components/)
.storybook/     Storybook config, theme decorator, next/* and auth-client mocks (docs/storybook.md)
proxy.ts        Redirects signed-out requests for protected pages to /sign-in
lib/auth/       Sign-in policy, Better Auth instance, session helpers (docs/auth.md)
vite.config.ts  vinext, Tailwind and Cloudflare plugins
wrangler.jsonc  Worker config and bindings
worker-configuration.d.ts  generated by wrangler types
.env.example    variables used by later steps
```

## Working on the platform

Issue templates, shared labels, the PR template and the Projects board: [docs/github-workflow.md](docs/github-workflow.md).
