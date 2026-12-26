# CTP Engineering Platform — Core + Design System build plan

Planner/reviewer: Opus (writes no app code). Builders: Haiku subagents, one per step, reviewed by Opus after each.

## Stack (decided)

| Concern | Choice |
|---|---|
| Framework | Next.js App Router API, run on Vite via **vinext** (`vinext` 1.4.x), deployed to **Cloudflare Workers** |
| Design system | **shadcn/ui** on Tailwind v4, CTP tokens in CSS variables, `/design-system` showcase route |
| Database | **Postgres on Neon**, **Prisma 7.x stable** (`7.10.x`, not the 8.0 RC that npm tags `latest`) with driver adapters: `@prisma/adapter-neon` for Neon hosts, `@prisma/adapter-pg` for local Postgres |
| Auth | **Better Auth** with Prisma adapter: GitHub OAuth + magic-link plugin |
| Cloudflare services | **KV** (auth rate-limit / secondary storage), **R2** (profile avatars). D1/DO/Queues not needed for core — revisit for later features |
| Email (magic links) | Pluggable mailer: console and dev outbox in dev, **Cloudflare Email Service** (`send_email` binding) in prod ([Cloudflare Email Service for magic-link email](docs/adr/2026-12-20-cloudflare-email-service-for-magic-links.md)) |
| Page-error gate | `pnpm build` = `vite build` + Playwright crawl of every route against the built app; fails on console errors, uncaught page errors, HTTP ≥ 400 on expected-OK routes, failed requests, and error-boundary markers |

## Roles and sign-in policy

Roles: `FELLOW`, `MENTOR`, `ALUMNI`, `STAFF`, `RECRUITER`, `EPL_PARTNER`, plus `GUEST` (no role given). Recruiters and guests have no accounts: they look at the public pages.

| Role | GitHub | Magic link |
|---|---|---|
| FELLOW, STAFF | yes | no |
| MENTOR, ALUMNI | yes | yes |
| EPL_PARTNER | no | yes |
| RECRUITER, GUEST | no | no |

Assumption: mentors and alumni can use either method (the brief did not say). Roles come from staff-issued **invitations** (by email or GitHub login). Uninvited sign-ins are refused, by email and by GitHub ([Accounts by invitation only](docs/adr/2026-12-25-accounts-by-invitation-only.md)), unless the login is in `BOOTSTRAP_STAFF_GITHUB_LOGINS`.

## Steps (each = one Haiku subagent, built on its own; Opus reviews but does not fix, and review notes stay outside the repo until the end)

1. Scaffold: vinext app targeting Workers, TypeScript strict, Tailwind v4, pnpm, wrangler config, lint/typecheck scripts.
2. Design system: shadcn init + core components, CTP tokens, layout shell, `/design-system` page.
3. Shared schema: Prisma schema (users, auth tables, roles, profiles, cohorts, organizations, invitations), Neon/pg adapter factory, seed.
4. Auth: Better Auth (GitHub + magic link), sign-in policy by role, sign-in page, session helpers, route protection.
5. Profiles: view/edit own profile, public profile pages, staff invitation admin, R2 avatar upload.
6. Page-error build gate: Playwright verify script wired into `build`, plus CI workflow.
7. Component tests: Storybook with its Vitest integration — stories for design-system components and pages run as browser tests, a11y checks in light and dark, play-function interaction tests (profile form, sign-in, theme toggle), wired into CI.
