# CTP Engineering Platform

The CUNY Tech Prep (CTP) engineering platform: one place for the program's people and their work. Fellows (college students learning software engineering in cohorts) work alongside mentors, alumni, staff, recruiters and EPL (employer) partners, and the public meets them at demo night.

This repo holds the **core** (sign-in, roles, profiles, the shared data model), the **design system**, homework, the help pages and the staff tools. Features are built on top of the first two.

## Stack

| Concern | Choice |
|---|---|
| Framework | Next.js App Router API on Vite via **vinext**, deployed to **Cloudflare Workers** |
| UI | **shadcn/ui** on Tailwind CSS v4, CTP tokens in `app/globals.css` |
| Database | **Postgres on Neon**, **Prisma 7** with driver adapters (Neon in production, `pg` for local Postgres) |
| Auth | **Better Auth**: GitHub sign-in for fellows and staff, magic links for partners. Invited people only |
| Cloudflare services | KV, R2, Email Service, Turnstile, Workers AI and Vectorize. D1, Durable Objects and Queues when a feature needs them. Bindings live in `wrangler.jsonc`, once per environment (top level, `env.staging`, `env.production`; see `docs/deploys.md`) |

There is no `next` package: `next/*` imports (`next/link`, `next/navigation`, `next/headers`…) come from vinext. Don't install `next`.

Why each choice was made: see `docs/adr/`. How teams use issues, labels, PRs and GitHub Projects: `docs/github-workflow.md`. The twice-weekly brief for TPMs: `docs/tpm-brief.md`.

## Roles and sign-in

Roles: `FELLOW`, `MENTOR`, `ALUMNI`, `STAFF`, `EPL_PARTNER`, `INSTRUCTOR`, `TA`. Fellows and staff sign in with GitHub; EPL partners use magic links; mentors and alumni can use either. Someone can have several roles, and then the strictest sign-in rule counts. Only people staff have invited can sign in, and the invitation gives the role. Recruiters and guests (such as demo-night visitors) have no accounts and use the public pages. Details: `docs/auth.md`.

## Repo layout

```
app/              routes (App Router): pages, layouts, route handlers under app/api
components/ui/    shadcn/ui components (generated; change only when needed)
components/ctp/   CTP components built from the ui layer (RoleBadge, PageHeader, SiteHeader…)
components/homework/  the code box, results and other homework pieces
components/docs/  the help pages' menu, search, examples and demos
content/docs/     the help pages at /docs, one MDX file each
lib/              shared server and client code: db, auth, roles, utils
prisma/           schema.prisma, migrations, seed
generated/        Prisma clients (git-ignored, rebuilt on install)
examples/homework/  made-up homework problems, loaded by the seed
content/class-docs/  the syllabus of a track, one Markdown file. Anyone can read it
stories/pages/    Storybook stories for the pages (a component's stories are beside it)
policy/           rules for the Cloudflare settings and the workflows (docs/deployment-checks.md)
docs/             how each part works, and docs/adr (decision records)
scripts/          build and check scripts, the page-error gate, homework import, the TPM brief, the protected code check
dashboards/       what each feature shows on the platform dashboard, one file each
```

## Commands

```
pnpm install        install (also generates the Prisma clients)
pnpm local          everything at once: Postgres, made-up people, build and start (docs/local.md)
pnpm dev            dev server
pnpm build          production build (includes the page-error gate)
pnpm start          run the built Worker locally (wrangler dev)
pnpm typecheck      tsc --noEmit
pnpm lint           oxlint
pnpm test           vitest
pnpm smoke          the pages a class needs, in under two minutes (after pnpm build:bundle; docs/tests.md)
pnpm test:stories   every story as a browser test, in light and dark
pnpm check:policies  our rules for wrangler.jsonc and the workflows (needs Conftest or Docker)
pnpm check:runner   check the code runner in Chrome, Firefox and Safari (after pnpm build:bundle)
pnpm db:migrate     create and apply a migration (local Postgres)
pnpm db:seed        seed local data (idempotent)
pnpm homework:import examples/homework   check a folder of homework problems
pnpm github:practice  a practice GitHub on this computer, to try Publish on a team's board with
pnpm homework:repo  a practice homework repo on this computer, to try Resync with
pnpm staff:restore-admin <github-login>   make someone on staff an Admin when nobody can
pnpm brainstorm:score   score how well a method finds issues that are alike, on made-up ones
pnpm db:check       fail if the database and schema.prisma differ
pnpm build:staging  build for the staging Worker (CI deploys it; see docs/deploys.md)
pnpm run deploy     deploy the top-level config by hand (not `pnpm deploy`, pnpm's own command). Staging and production deploy through CI
```

Local setup without `pnpm local`: Postgres 16 with `DATABASE_URL` in `.env` (Node scripts) and `.dev.vars` (the Worker). Copy the `.example` files. Never commit real secrets.

## Conventions

- **Small commits.** One focused change per commit, conventional-commit messages (`feat(auth): …`, `fix(ui): …`, `docs: …`). Don't mix refactors with features.
- **Use the design system.** Build UI from `components/ui` and `components/ctp` and the tokens in `app/globals.css`. New colours or patterns go into the tokens and the design system pages (`content/dev-help/design`, at `/dev-help/design`) first, not into one page. A component with stories needs its explanation there; a test checks.
- **Keep pages focused, and break up a page before you fold too much of it.** Before you add a page, or a part to one, read **Focused pages** in `content/dev-help/design/index.mdx`.
- **Server components by default.** Add `"use client"` only where a component needs state, effects or browser APIs.
- **Workers runtime.** Code runs on Cloudflare Workers, not Node. Read config and bindings through the helpers in `lib/`, not straight from `process.env`. Don't share a database client across requests.
- **Queries leave out protected fields, like `User.email`.** Name one to get it (`select: { email: true }`), and the PR needs Ryan's review. Use the clients from `lib/db.ts` and `lib/db-node.ts`, and the type `Tx` in transactions. See `docs/protected-code.md`.
- **Schema changes go through migrations.** Edit `prisma/schema.prisma`, run `pnpm db:migrate`, commit the migration with the schema. Never edit an applied migration; CI checks order and drift. Ryan reviews every one. Shared paths need a code owner's review (`.github/CODEOWNERS`). See `docs/migrations.md`.
- **Roles live in one place.** `lib/roles.ts` and the Prisma `Role` enum must match; a test enforces it.
- **People can have several roles.** Check `session.user.roles`, or `rolesOf()` for a database row, never `role` on its own. Find people with `hasRole()`. Roles change only through `lib/admin/roles.ts`.
- **Staff checks ask for a permission, never for a role.** Use `requirePermission` in a page, `withPermission` in a route and `can` anywhere else, with a name from `lib/permissions.ts`. A test fails for an admin page or route without one. See `docs/permissions.md`.
- **Protected code needs Ryan's review, so use it only when the task can't do without.** The last part of `.github/CODEOWNERS` lists the code, and marks in `prisma/schema.prisma` the tables and fields. The rules are in `docs/protected-code.md`. While you write code:
  - Look for a function that the list has as `open` or `checks` first, and use that.
  - Before you use something protected, write a function around it, or change the schema in any way, tell the person that it needs Ryan's review and why the task needs it. Keep that part small, in a PR of its own where that works.
  - When you add or change a table or field, go over the list in `docs/protected-code.md#marks-in-the-schema` and put the mark in the schema yourself: contact details, secrets, private writing and one person's work or cost are `@protected`, and what decides access is `@protected write`. Not sure? Mark it, and say so in the PR.
  - Never go around the check. No `process.env`, raw SQL, binding or `fetch` to another site in place of a protected function. Never take a mark off, open something in the list, or remove or weaken a permission check to make it green.
- **No secrets in code, logs or responses.**
- **Log a problem with `logError` from `lib/observability/log.ts`,** never with `console`. Name the problem in `lib/problems.ts`. Never put what someone typed or a protected field in a log or in the text of an error, and don't cast around the types. What's private in an address goes after the `?`, never in the path. See `docs/observability.md`.
- **Email to a person goes through `emailPerson()` in `lib/email/person.ts`.** You name the person by id, and never see an address. See `docs/email.md`.
- **Slack posts go through `postToSlack()` in `lib/slack/post.ts`,** to a team's own channel. No names, no email addresses and nothing a fellow wrote. See `docs/slack.md`.
- **Product events go through `lib/events`.** Name them `<module>.<object>.<action>`, add them to `lib/events/catalog.ts`, never put personal data in properties. See `docs/events.md`.
- **Workers AI and Vectorize exist only on staging and production.** Reach them through `lib/ai/runtime.ts` and handle `AiUnavailableError` locally. See `docs/ai.md`.
- **A feature's own numbers go on `/platform`.** Add a file in `dashboards/`, with counts only and nobody's name. See `docs/platform-dashboard.md`.
- **Experiments and flags go through `lib/experiments`.** A new flag is a line in `flag-list.ts`, in the PR that uses it. Fellows run A/B tests of a flag at `/platform/flags`. Other experiments are registry entries reviewed in a PR. See `docs/experiments.md`.
- **Homework code runs in the browser, in the locked frame.** Use `components/homework/code-runner.tsx`, never `eval` or a server. Real homework problems, hints, solutions and tests never go in this repo. See `docs/code-runner.md`.
- **Haiku answers through `lib/ai/classroom-router.ts`, and only checked replies are shown.** It can be missing, so always have something written to show instead. Never add a name, an email or a login from an account. See `docs/ai.md`.
- **We made people promises about their data, and `docs/privacy.md` has all of them.** Read it before you save, show, log, export or send anything about a person. For example, homework chats stay in the fellow's browser: never save what they say, on the server or anywhere else. If the task would break a promise, stop and tell the person. That page and the help pages change first, in the same PR.
- **Private things go on the dashboard.** `/me` is for the person who's signed in, and `/people/[id]` only loads what other people can see. A fellow's homework and AI help for staff, TAs and instructors are on `/people/[id]/private`. See `docs/profiles.md`.
- **What homework is out goes through `lib/homework/out.ts`.** It goes out by itself, per section, so never ask `publishedAt`. See `docs/homework.md`.
- **Who reads the syllabus and the class docs goes through `lib/class-docs/access.ts`.** The web dev syllabus is one Markdown file in this public repo, `content/class-docs/web-dev.md`, so anyone can read it. Never put names of speakers, partners, TAs or fellows in it, rooms, or links to recordings, also not in a draft. The view for class never shows anything about one fellow. See `docs/class-docs.md`.
- **Homework access goes through `lib/homework/access.ts`.** A fellow sees their own work, a TA reads every section of their track and answers in their own, an instructor answers in all of them. Both need the account role in the track and a place in a section now. Hint notes, written hints and the interviewer's notes are staff only, and `lib/homework/staff-notes.ts` is their one reader. Solutions are for TAs and instructors, through `lib/homework/solutions.ts`, and never go to the router. See `docs/homework.md`.
- **Help pages are in `content/docs`.** When you change how a feature works, change its page. Examples there use our real components with made-up data and never call an API. See `docs/help-pages.md`.
- **Teams change in `lib/teams`.** A router key that a team owns stays on when its person leaves, so code that stops someone's keys gets them from `keysOf()` in `lib/admin/leaving.ts`. See `docs/teams.md`.
- **Cohorts change in `lib/cohorts`.** What fellows can do starts with `fellowPlace()`, and lists of fellows leave out the ones who were dropped (`lib/cohorts/dropped.ts`). Which cohorts an EPL partner works with decides whose names they see, so it's in `partner_cohorts` and never comes from an invitation. See `docs/cohorts.md`.
- **The audit log is written with `writeAudit()`** (`lib/admin/write-audit.ts`), which also saves what an entry is about. That decides who reads it. See `docs/data-model.md`.
- **Changing `wrangler.jsonc` or a workflow? Run `pnpm check:policies`.** Never loosen a rule in `policy/` to make it green. See `docs/deployment-checks.md`.
- **Fake people only outside production.** Dev and staging data comes from `pnpm db:seed`. The platform data teams read production only through the masked `analytics` views, which give counts and not what one person did. A new view must pass `lib/analytics/views.test.ts`. See `docs/data-teams.md`.

## Definition of done

A change is done when all of these hold:

1. `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.
2. `pnpm build` passes, including the **page-error gate**: every page loads in a real browser with no console errors, no uncaught page errors, no failed requests and no error-boundary output.
3. New or changed behaviour has tests.
4. New or changed UI has **Storybook stories** that pass as Vitest browser tests, including **accessibility checks in both light and dark themes**, and interaction tests for anything a user clicks or types into.
5. UI was looked at in light and dark, at desktop and mobile widths.
6. A change that makes an **architecture or stack decision** (a new service, library, data-model pattern, auth rule…) adds a record in `docs/adr/` using the template there. Name it `YYYY-MM-DD-kebab-title.md` as `docs/adr/README.md` says; there is no list of records to update.
7. Docs in `docs/` and this file are updated when commands, setup or conventions change.
8. `node scripts/protected-code.mjs` was run on the committed work, and the PR's description has what it found and why the task needs it.
9. The work is in small, focused commits.
