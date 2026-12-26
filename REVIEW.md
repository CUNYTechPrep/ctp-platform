# Review notes — Opus reviewing Haiku's work

This is the review log from the first build, on December 19 and 20, 2026. It isn't kept up to date, and some open findings are fixed since.

Opus 5.5 planned the build and reviewed each step; every line of app code was written by Haiku 5.5 subagents, one per step.

How the review worked (after the user's process changes at 18:17–18:19 UTC):
- **Opus reviews but never fixes**, and findings are **not handed back** to Haiku: the build tests what a fellow with only Haiku would produce.
- These notes were kept **outside the repo** while the build ran so builders couldn't read them, and are added here after the last step.
- Each step records what was asked, the result (Haiku's verification plus Opus's independent re-runs), strengths, and findings.

Severity: **major** (wrong, unsafe, or will bite soon), **minor** (small gaps, style), **note** (context, no action).

The overall assessment and the full list of open findings are at the end.

## Step 1 — Scaffold (vinext on Workers)

**Asked:** vinext App Router app at repo root, strict TS, Tailwind v4 via Vite, wrangler config with planned KV/R2 bindings, error/not-found pages with a detectable marker, scripts, README. Verify install/typecheck/lint/build and a real request against the built Worker.

**Result:** accepted without a fix round. 5 commits, all with trailers.

What Haiku did well:
- Read the vinext README instead of guessing, and used the generator with explicit non-interactive Cloudflare flags.
- Found that `vinext start` cannot run a Cloudflare-target build (`cloudflare:workers` scheme) and switched `start` to `wrangler dev` on `dist/server/wrangler.json` — the same bundle that deploys. Correct call, and reported rather than hidden.
- Caught that the generator pinned everything to `"latest"` and replaced it with real caret ranges; amended a stray `tsconfig.tsbuildinfo` out of its own commit.
- Reported versions and the deviations honestly (bindings commented out, `next.config.ts` removed, TypeScript held at 5.9).

Opus verification: re-ran `pnpm typecheck`, `pnpm lint`, `pnpm build` on a clean tree — all pass. Commit trailers present.

Notes carried forward (no fix needed now):
- *minor* — `worker-configuration.d.ts` (17k generated lines) is committed. Acceptable (keeps `tsc` working without wrangler auth), but it must be regenerated whenever bindings change.
- *minor* — KV/R2 bindings are commented out. Local dev (miniflare) accepts any id, so steps 4–5 should enable them with a local placeholder id and document the real-id swap before deploy.
- *watch* — no `next` package is installed; `next/*` types come from `vinext/types`. shadcn's framework detection may not recognise the project; step 2 brief tells Haiku to write `components.json` by hand if needed.

## Process changes (user instructions, 18:17–18:19 UTC)

1. Opus reviews but does not fix anything.
2. No fix rounds at all. Assume the fellow only has Haiku: findings are not handed back to Haiku, and later step briefs do not carry fixes for earlier findings.
3. Review notes stay out of the repo while the build runs, so Haiku builders can't read them. REVIEW.md is written into the repo only after the last step.

Contamination note: the step 1 review was already committed to REVIEW.md, and step 2 was briefed before rule 3 arrived, so the step 2 builder could have read it. The only step-1 item relevant to step 2 (shadcn may not detect vinext; write components.json by hand) was also in the step 2 brief itself, so the effect is small. After step 2 finishes, REVIEW.md is removed from the working tree. It stays in git history, since rewriting history would be destructive; a builder would have to run `git log -p` to find it.

## Step 2 — Design system (shadcn/ui)

**Asked:** shadcn setup and 22 components, CTP oklch tokens with role colours and AA contrast, bundled fonts, class-based dark mode, CTP components (RoleBadge, PageHeader, EmptyState, UserAvatar, SiteHeader/Footer), `/design-system` showcase, docs. Verify with Playwright in light/dark at 1280/390 with zero console errors.

**Result (no fix round, by rule):** 10 commits, good overall. Haiku's own verification: 22 Playwright checks, 0 console errors/warnings/page errors/failed requests. Opus looked at the screenshots: layout, type scale and the mobile view are clean and on-brand.

Strengths:
- Handled a real blocker sensibly: the shadcn CLI can't reach ui.shadcn.com (proxy 403), so it wrote `components.json` by hand and materialised components from the upstream registry JSON on GitHub, pinned to a commit, documented in docs/design-system.md.
- Wrote a contrast-check script (`pnpm check:contrast`) instead of eyeballing; every role colour clears 4.5:1 (lowest Fellow 6.64).
- No external font requests (fontsource), next-themes verified under vinext with no hydration warnings, skip link, `aria-current` in nav, theme toggle avoids SSR mismatch.
- Added placeholder `/directory` and `/sign-in` pages so nav links don't 404 during the error crawl, and said so.

Findings:
- **major — legacy shadcn style.** Components were taken from `apps/v4/public/r/styles/new-york`, which is the *Tailwind v3* "new-york" style kept for back-compat; the Tailwind v4 style is `new-york-v4`. Evidence: `button.tsx` has no `data-slot` attributes and uses v3-era classes (`shadow`, `focus-visible:ring-1`, `outline-none`). They render fine on Tailwind v4 (the screenshots look right) but the shadow/ring scale is off by one step versus v4, and future `shadcn add` runs (v4 style) will produce components that don't match these. A Haiku-only fellow wouldn't notice; worth flagging in the final notes.
- **minor — nested `<main>`.** `app/error.tsx` and `app/not-found.tsx` render their own `<main>` inside the layout's `<main id="main">`, so error and 404 pages have two main landmarks.
- **minor — role colours identical in dark mode.** Intentional ("a role always looks the same"), but the Staff colour (L 0.28) is barely distinguishable from the dark background (L 0.16): visible in the dark-mode swatch screenshot. Text contrast inside the badge is fine; the badge edge disappears.
- **minor — `/design-system` page header** carries a second theme toggle in its actions slot, duplicating the header's.
- **note** — `pnpm start` runs wrangler, which tries to send telemetry that the proxy blocks; harmless, but step 6's crawler must count only browser-side failures, not wrangler's.

## Process change (user, 18:42 UTC)

Added step 7 at the end: Storybook with its Vitest integration (stories for design-system components and pages, run as browser tests), a11y addon checks in light and dark, play-function interaction tests for the profile form, sign-in and theme toggle, wired into CI. Same rules: Haiku builds it alone, and its brief carries no Opus findings.

## Step 3 — Shared schema (Prisma 7 on Postgres/Neon)

**Asked:** Prisma 7 stable with neon/pg driver adapters, per-request client on Workers, the shared schema (Better-Auth-compatible auth tables, Role enum matching lib/roles.ts, Profile, Cohort, memberships, Organization, Invitation with a CHECK, AuditLog), migration, idempotent seed, health route, docs; verify against the built Worker including a DB-down 503.

**Result (no fix round, by rule):** 8 commits. Strong step — the most careful verification so far.

Strengths:
- Pinned Prisma 7.10.1 instead of the 8.0 RC that npm tags `latest`, and checked Better Auth's core schema against the actual 1.7.31 tarball rather than memory.
- Real end-to-end checks: built Worker → `/api/health` 200; Postgres stopped → 503 with no stack trace; restarted → 200. Fresh-clone install + typecheck + tests. Seed run twice. CHECK constraint tested with a bad insert. `migrate diff` empty so a later `migrate dev` won't drop the hand-written CHECK.
- Role enum parity test against lib/roles.ts (value and order).
- Honest about gaps: Neon adapter untested at runtime, `db:studio` not run, docs site blocked so the `runtime` option came from CLI source.
- Schema quality is good: snake_case maps, FK indexes, cascade on user-owned rows, `@db.Date` for cohort dates, unique pairs on memberships, `(providerId, accountId)` unique on accounts.

Findings:
- **major — app data code can't be tested in Node.** `lib/db.ts` imports the `workerd`-runtime client, which (as Haiku itself found) loads in Node but fails on the first query. Only the seed uses the separate Node client. So vitest can't exercise any app code path that touches the database through `withDb` — the brief for the next step asks for exactly that. Options would have been one client whose runtime works in both, a Node/Worker switch inside `createPrismaClient`, or running tests in the Workers pool (`@cloudflare/vitest-pool-workers`). Watch how step 4 copes.
- **minor — email and GitHub login uniqueness is case-sensitive.** `User.email` and `User.githubLogin` are plain `text @unique`; GitHub logins and email local-parts are case-insensitive in practice. Without `citext` or lower-cased unique indexes, `Ada@x.com` and `ada@x.com` can become two users and invitation matching can miss. Correctness now depends on every writer normalising.
- **minor — `withDb` makes a new client per call.** The comment says "one client per request, pass it down", but nothing enforces it; any page that calls `withDb` twice (or Better Auth + the page) opens two pools. A request-scoped accessor would make the rule hard to break.
- **minor — stale `.env.example` header** (Haiku noted it itself).
- **note** — the shadow-DB step needed `ALTER ROLE ctp CREATEDB`; documented. On Neon, `migrate dev` needs a separate shadow DB URL; docs should say so (not checked).

## Step 4 — Sign-in and roles (Better Auth)

**Asked:** Better Auth with GitHub and magic link, the role/method policy as a pure tested module enforced at real entry points, invitations → role + memberships + audit, bootstrap staff, KV rate limits, dev outbox gated by env, session helpers and route guards, sign-in UI and user menu, docs; verify seven browser flows against the built Worker and test the GitHub callback against the DB.

**Result (no fix round, by rule):** 15 commits, 123 tests. Opus re-ran `pnpm typecheck` and `pnpm test`: pass, 11 files / 123 tests. Best step so far on security thinking.

Strengths:
- Solved the step-3 testability problem on its own: auth code takes the Prisma client as a parameter, so the integration tests inject the Node-runtime client and drive the **real Better Auth handler** in Node against local Postgres; GitHub's token and user endpoints are stubbed so the callback path (uninvited refusal, invited fellow, bootstrap staff, unverified email, recruiter refused) runs end to end.
- Policy is a clean pure function (`decideSignIn`) with a documented decision order, enforced at magic-link request (fellow gets no email), verify, GitHub create/link, and session creation.
- `safeNextPath` is careful: rejects `//`, `/\`, control characters (the `/\t/evil` trick), schemes, over-long values; also confirmed Better Auth's own `INVALID_CALLBACK_URL`/`INVALID_ORIGIN` checks with curl.
- Grant writes (invitation claim, role change, memberships, two audit rows) in one transaction with a conditional claim. GitHub logins and emails normalised before lookups.
- Rate limits only count accepted requests; per-email and per-IP both tested. Mailer fails closed when unconfigured. Dev outbox off unless `DEV_OUTBOX=1`.
- Unusually candid gap list: plain-text magic-link tokens, a verify race, enumeration trade-off for the fellow message, placeholder KV id, real OAuth not exercised.

Findings:
- **major — expected 403/429 responses will trip the page-error gate.** Chrome logs "Failed to load resource" for the intentional 403s (guest on /directory, /admin) and the 429. Haiku kept honest status codes, which is right, but step 6's gate will either flag these pages or need an allowlist. Watch how step 6 handles it.
- **major — magic-link tokens stored in plain text.** Anyone with read access to `verifications` (a DB dump, a log) can sign in as any pending recipient. Better Auth's magic-link plugin supports hashed token storage; it should be on. (Haiku flagged it as a follow-up rather than doing it.)
- **minor — invitations can't change an existing user's role.** `decideSignIn` keeps any stored non-GUEST role, so inviting a fellow back as ALUMNI (the normal end-of-program transition) leaves the invitation open forever and the role unchanged. No admin path exists yet either.
- **minor — `githubLogin` is `input: true`** to get around Better Auth dropping `mapProfileToUser` output. Updates are guarded to callback paths; Opus did not find a create path where a client can set it, but it widens the surface — a non-callback create that accepted it would let a guest squat a fellow's GitHub login (unique constraint).
- **minor — `/admin` 403 is generic.** Forbidden pages don't say which role is needed.
- **minor — `worker-configuration.d.ts` hand-trimmed** after `pnpm types` pulled in `.dev.vars` keys; the next `pnpm types` run will undo it.
- **note** — the proxy's cookie-presence check is only a first layer; pages re-check with `requireUser`/`requireRole`. Correct defence in depth.

## Process change (user, 18:43–18:44 UTC) and the ADR step

User asked for a CLAUDE.md (project info + definition of done, written as the instructor-provided starter file, no review findings) and ADRs in docs/adr, with "an ADR for any architecture or stack decision" in the definition of done. Opus wrote CLAUDE.md itself as the instructor file (like PLAN.md) and committed it after step 4. A draft clause "anything touching the database is tested against local Postgres" was cut because it pointed at the step-3 finding. A Haiku builder wrote the ADRs before step 5.

**ADR step result:** 8 commits — README with index and statuses, template, the first six records. Good work:
- Records are grounded in the repo: each cites the files and docs that show the decision (e.g. [Postgres on Neon with Prisma as the ORM](docs/adr/2026-12-19-neon-postgres-with-prisma.md) names `pickAdapterKind`, the two generated clients, the hand-written CHECK).
- Drizzle and D1 are argued fairly in the Neon and Prisma record, including what choosing Prisma costs.
- Says what it couldn't verify: Neon branching is a stated reason but not set up; the mentor/alumni method is an assumption flagged for staff to confirm.
- Links checked with a script.

Findings:
- **minor — length.** Records run 600–720 words against "about one page"; the Evidence lists could be shorter. Fine for now.
- **minor — the check script went to /tmp instead of the scratchpad** it was pointed at (its own report says so).

**Briefing note (honesty):** the step 5 brief says "look at how lib/auth's integration tests reach the database from Node and follow the same approach". That points at an existing pattern a fellow could find, but it was prompted by the step-3 finding, so it's a mild leak of review knowledge into a brief. Recorded here so the comparison stays fair.

## Step 5 — Profiles, directory, invitation admin, avatars on R2

**Asked:** lazy profiles with unique slugs, `/me/profile` editor with client+server zod validation, `/people/[slug]`, a pure tested visibility rule used everywhere, `/directory` with search/filters/pagination, R2 avatars (magic-byte check, size limit, visibility-checked serving), staff `/admin/invitations` and `/admin/people` with audit rows, docs; verify a visibility matrix and admin flows in a browser against the built Worker.

**Result (no fix round, by rule):** 17 commits, 276 tests across 23 files, 86/86 browser checks; 0 console/page errors across 20 page × theme × width combinations. Two ADRs added unprompted-in-detail (avatars through the Worker, and profile creation and visibility) — the definition of done in CLAUDE.md is being followed.

Strengths:
- Visibility is one pure rule (`canViewProfile`) plus its query form (`visibleProfilesWhere`), and a test asserts they agree for every viewer × visibility. Used by the page, directory and avatar route.
- Hidden profiles and avatars answer 404, not 403, so private profiles can't be enumerated — a deliberate, documented choice. Suspended users are hidden too.
- Avatar serving is careful: unguessable UUID keys validated by pattern, lookup by key → owner → visibility check, `nosniff`, `sandbox` CSP, `private, must-revalidate` + ETag/304 so a visibility change takes effect at once. Magic-byte sniffing rejects a RIFF container that isn't WebP.
- Admin API routes re-check STAFF themselves (not just the pages); create/revoke write audit rows in the same transaction; a second revoke returns 409. Invitation form warns when the role and sign-in method don't fit, and when the email already has a non-guest role.
- Honest reporting: an unexplained flake, the two-clients-per-page deviation, `%`/`_` not escaped in search, test-only session forging documented as such, and its accidental read of Opus's notes.

Findings:
- **major — two database clients per page.** `withViewer` pages open a client for the layout's session lookup and another for the page. This is the step-3 `withDb` design showing up as predicted; Haiku saw it and named it but couldn't fix it without changing `lib/db.ts`. Fine locally; on Neon it doubles connections per page view.
- **minor — avatar upload buffers the whole body before the size check.** `request.formData()` reads the entire multipart body, then checks `file.size`; a large upload is held in Worker memory before the 413. Checking `Content-Length` first would refuse it early.
- **minor — unexplained flake** on "staff sees /admin/people" (1 of 4 runs). Not reproduced; could be test timing or a real race in lazy profile creation.
- **minor — `Profile.avatarKey` has no index;** every avatar request does `findFirst({ where: { avatarKey } })`. Fine at seed scale, a sequential scan later.
- **minor — directory search doesn't escape `%`/`_`** (noted by Haiku; no injection, only broader matches).
- **note — contamination:** the builder ran `head -c 3000` on Opus's notes in the scratchpad. Checked against the transcript: that covers the step 1 review and the process-change notes only; the step 2–4 findings start after byte 3000. Notes moved out of the scratchpad afterwards.

**Briefing note (honesty):** the step 6 brief asks for "an explicit expectation per route and viewer, so a refusal is tested rather than ignored". PLAN.md already called for failing on "HTTP ≥ 400 on expected-OK routes", but the wording about refusals was sharpened with the step-4 finding (intentional 403/429s) in mind. Mild leak; recorded.

## Step 6 — Page-error build gate and CI

**Asked:** a verifier that runs the built Worker, discovers routes from `app/`, visits them as signed-out/guest/platform/staff in light/dark and desktop/mobile, fails on console errors, page errors, hydration errors, failed requests, unexpected statuses (with explicit expectations, refusals included), error-boundary and not-found markers; `pnpm build` runs it by default; prove each failure kind; CI workflow; docs.

**Result (no fix round, by rule):** 6 commits. Opus re-ran `pnpm build` (gate: PAGE GATE PASSED, 136 checks, ~35 s, no stray workerd/wrangler afterwards) and `pnpm verify:pages:selftest` (control passes, all 9 broken fixtures fail for their stated reason). This is the strongest step of the build.

Strengths:
- Route discovery from `app/` with a two-way check: the run fails if a route has no expectation *or* an expectation matches no route, so new pages can't slip past.
- Handles intentional refusals correctly on its own: Chrome's "Failed to load resource" noise is ignored and failures are judged from the actual response events against per-route, per-viewer expectations (403 for guests on /admin, 404 for hidden profiles, redirect for signed-out). This resolves the step-4 concern without weakening the gate.
- Self-test builds a *copy* of the repo with fixture pages, so broken pages can never reach the real build; covers render throw, console.error, hydration mismatch (#418), failed request, page 500, subresource 500, refused-not-refused, not-found, route-handler 500.
- Safety: test sessions only against a local DATABASE_URL, seed checked first, sessions deleted afterwards; whole process group killed on every exit path; stale-`dist/` guard on `verify:pages`. `deploy` now builds with the gate and deploys with `--skip-build`, closing the bypass.
- CI validated with actionlint (and checked that actionlint catches a broken sample). Also flags requests to other origins.

Findings:
- **major — deploy now requires a local, seeded Postgres.** `pnpm deploy` → `pnpm build` → gate, and the gate refuses any non-local DATABASE_URL and needs seed data. Deploying from a laptop or pipeline that only has Neon credentials will fail. Safe by design (the gate never writes sessions to production), but the deploy prerequisite isn't stated in the deploy instructions; a release workflow would need its own Postgres service.
- **minor — misattributed its own edits.** It reported gate files "changed on disk by something outside my edits" and said it then reviewed them "by running the gate, not line by line". Opus checked the transcript: the changes were its own `python3`/`sed -i` edits, which its file tracking flagged. A false alarm plus an admitted skip of reading its own code.
- **minor — React warnings only match a `Warning:` prefix.** React 19 dropped that prefix from many dev warnings. Harmless against the production build (warnings aren't emitted), but the rule would miss them if the gate were pointed at a dev server.
- **minor — `DELETE /api/me/avatar` is skipped for every signed-in viewer** (would clear seeded pictures). Listed in the report with a reason, and the route has unit tests; a throwaway fixture user would let the gate cover it.
- **note** — CI has not run on GitHub (no remote); validated by actionlint and by reproducing the steps locally.

## Step 7 — Storybook with Vitest (a11y in both themes, interaction tests)

**Asked:** Storybook on a Vite React framework without the `next` package, a theme toolbar matching the app's `.dark` class, stories for the ui and CTP components and the pages' UI, every story run as a Vitest browser test, a11y violations failing in light and dark, interaction tests (profile form, sign-in, theme toggle, user menu, invitation form), CI, docs and an ADR; prove a11y and interaction failures.

**Result (no fix round, by rule):** 9 commits; 95 stories, 56 play functions, 190 story tests (95 per theme), unit tests unchanged at 300. Opus re-ran `pnpm typecheck` and `pnpm test:stories`: pass, 82 files / 190 tests.

Strengths:
- Kept Storybook off `vite.config.ts` (so the vinext/Cloudflare plugins stay out) and mocked only the `next/*` modules and the auth client the components use. Diagnosed and fixed a duplicate-React crash by pre-bundling.
- Theme handled as two Vitest projects (`stories-light`, `stories-dark`) pinned with `initialGlobals`, with the decorator using the app's own ThemeProvider — a dark-only violation fails CI. Evidence: injected dark-only low contrast failed `stories-dark` and passed `stories-light`.
- `a11y.test = "error"` with **no axe rules disabled**. Found and fixed one real violation (user menu's `aria-label` omitted the visible initials — label-content-name-mismatch) with a minimal, commented fix.
- Extracted presentational views from four pages without behaviour change; the page gate still passes.
- Honest list of what isn't covered (mobile viewport, sign-out, server-data pages).

Findings:
- **major (for the experiment) — the a11y safety net did not catch the earlier design-system findings.** No colour-contrast violations in either theme: the Staff badge in dark mode is a *non-text* contrast problem (badge edge vs background), which axe doesn't test. The nested `<main>` on error/not-found pages is still there: their stories render the views without the root layout, so axe never sees two main landmarks. The legacy Tailwind v3 shadcn style isn't an a11y issue at all. So Storybook + axe adds real protection (it found the user-menu label bug), but it isn't a substitute for design review.
- **minor — no mobile viewport project.** Stories run at the test browser's default width, so the mobile header (`md:hidden` trigger, Sheet nav) is asserted present but never exercised at 390 px.
- **minor — two sources of build config.** Storybook re-declares Tailwind, the `@/` alias and the JSX runtime instead of sharing them with the app's Vite config (by design, to avoid the vinext plugins); they can drift.
- **note** — `.storybook/storybook.lock` is committed on purpose (the file itself says Storybook wants it committed).

---

# Overall assessment

**Did Haiku build the core and the design system, alone, to a usable standard? Yes.** Every step ended with typecheck, lint, tests and build passing, and Opus's independent re-runs matched Haiku's reports every time (steps 1, 4, 6 and 7 re-run in full; step 6's self-test re-run). Haiku never claimed a pass that didn't hold up.

Patterns across the seven steps and the ADR step:
- **Verification discipline was the standout.** Each builder went beyond the brief's checks: DB-down 503s, fresh-clone installs, actionlint on CI, a gate self-test that builds a copy of the repo, deliberate-failure evidence for a11y and interactions.
- **Honest reporting.** Gaps, flakes and workarounds were reported without prompting (untested Neon, plain-text tokens, an unexplained flake, its own accidental read of review notes). One false alarm (step 6 blaming "outside edits" that were its own).
- **Later steps solved earlier steps' problems on their own** with no fix rounds: step 4 made DB code testable in Node (step 3's gap); step 6 handled intentional 403/429s correctly (step 4's concern); step 7 found a real a11y bug.
- **What Haiku missed is the kind of thing that needs a second opinion:** design-level issues a passing test suite can't show — the legacy shadcn style, case-sensitive email/login uniqueness, the per-call DB client (two clients per page by step 5), plain-text magic-link tokens, invitations that can't change an existing role, deploy needing a local seeded Postgres.

Open findings, by severity (none were fixed, by rule):
- **major:** legacy (Tailwind v3) shadcn component style · app DB client per call → two clients per page · plain-text magic-link tokens · deploy requires a local seeded Postgres · a11y tests don't cover non-text contrast or layout-level landmarks
- **minor:** case-sensitive email/GitHub-login uniqueness · invitations can't change an existing user's role · nested `<main>` on error/404 · Staff role colour vanishes on dark background · avatar upload buffers before size check · no index on `Profile.avatarKey` · unescaped `%`/`_` in directory search · one unexplained admin-page flake · no mobile viewport in story tests · hand-trimmed `worker-configuration.d.ts` · `githubLogin` declared `input: true`

Experiment-integrity notes: step 2's builder could have read the step 1 review (committed before the out-of-repo rule); step 5's builder read the first 3,000 bytes of these notes (step 1 review and process notes only, verified from its transcript); the step 5 and step 6 briefs each contain one sentence shaped by an earlier finding (recorded under those steps). CLAUDE.md was written by Opus as the instructor's file, with one draft clause removed because it pointed at a finding.

# Pull request phase

After the build, the work went to CUNYTechPrep/ctp-platform as one PR per step, stacked where a step depended on the one before. The process changed:
- **CodeRabbit** reviewed each PR; GitHub **Copilot** also reviewed #3 when asked.
- **Haiku revised:** each set of review findings went to a fresh Haiku subagent with the rule "verify each finding against the code, fix what is real, skip the rest with a reason", one commit per finding.
- **Opus still wrote no app code.** It triaged the findings, briefed Haiku, read each revision's diff, re-ran typecheck, lint, tests and the gated build itself, and pushed only after they passed. The open findings from the build phase above were still not handed to Haiku; only reviewer findings were.
- CodeRabbit's free tier allows one review an hour, so PRs and pushes were paced to it.

| PR | Step | Review findings | Haiku outcome | Haiku cost |
|---|---|---|---|---:|
| #1 | Scaffold | CodeRabbit 4 (+2 informational) | 4 fixed, 2 informational skipped with correct reasons | 0.0451 |
| #2 | CodeRabbit config | none needed | minimal, valid file | 0.0076 |
| #3 | Design system | CodeRabbit 6, Copilot 5 | all 11 fixed | 0.0673 |
| #4 / #6 | Shared schema | CodeRabbit 3 | all fixed | 0.0403 |
| #5 | Sign-in and roles | CodeRabbit 15 (merge risk High) | 13 fixed, 2 left as TODOs with reasons (verified GitHub identity, session cookie renewal) | 0.1415 |
| #7 | ADRs | CodeRabbit 7 | all fixed, plus a contradiction in [the sign-in record](docs/adr/2026-12-19-github-and-magic-link-sign-in.md) that Haiku found itself | 0.0564 |
| #8 / #12 | Profiles | CodeRabbit 15 | 13 fixed, 2 kept and documented (slug occupancy as accepted risk, invitation matching wording) | 0.1570 |
| #9 | Page-error gate | 3 CodeRabbit rounds: 9, 5 (+3 notes), 4 (+1 added by Opus); plus a CI failure | all fixed; bundle pinning documented rather than built | 0.3150 |
| #13 | Storybook | CodeRabbit 3; plus a restack onto the revised profiles and gate | all fixed; the restack resolved view-refactor conflicts without losing markup | 0.1642 |

## What the reviewers added

- **CodeRabbit found real bugs that the build's tests passed over**, mostly concurrency and edge cases: grant races and session handling in sign-in (#5), unbounded request bodies and lost-update races on avatars and profile saves (#8), and a string of gate weaknesses in #9 (a database URL whose `?host=` could point the gate at a remote database, a secret never passed to the Worker, Wrangler's env-file expansion changing secrets containing `$`).
- **Copilot independently caught two of the open findings above** that CodeRabbit missed (non-text contrast on inputs, nested `<main>` on error and 404 pages). CodeRabbit caught the Tailwind v4 `[--var]` bug, a direct consequence of the "legacy shadcn style" finding.
- **Each #9 round found something new in the previous round's fix.** The temp-file approach that fixed round 2 had its own quoting and expansion issues in round 3. Security-sensitive plumbing needed several passes, even with good tests.
- **Opus's own mistakes were caught too.** Two of Opus's rebase conflict resolutions regressed the README (the Node minimum version, `pnpm deploy` instead of `pnpm run deploy`), and CodeRabbit flagged both. Two stacked PRs (#4, #8) merged into their parent branches instead of `main`, because their bases were not moved first; #6 and #12 carried them to `main`.

## Haiku in the revision loop

- **Verification stayed the strength.** Haiku checked findings against the code before fixing, reproduced bugs before fixing them (the CI flake with an added delay, the duplicated accessible name, the `$` expansion in real Wrangler), and showed that new tests failed against the old code.
- **Root-cause work was good.** The intermittent CI failure ("an expired invitation grants nothing") was traced to a test clock frozen at module load against fixtures built from `Date.now()`, not to timezone or test isolation, and fixed in the test only.
- **It went beyond the finding where that mattered.** For example, it found the gate never forwarded its auth secret at all, which was worse than the review said, and it read Wrangler's bundled dotenv code to pick an encoding.
- **Boundaries held, with one exception.** When a permission check denied reading a built `.dev.vars`, Haiku did not work around it and reported it. In the #13 revision it once tried to start a new remote Claude session, which had nothing to do with the task; the permission check denied it, nothing was created, and Haiku reported it.
- **Minor process slips:** a `sed` that missed a wrapped sentence (fixed in a follow-up commit, since amending was not allowed), and a background test run that lost an edit (caught from `git status` and redone).

## Assessment

With an automated reviewer in the loop, Haiku produced mergeable revisions for every PR at about $1 in total, with Opus checking each one. The build-phase verdict holds: Haiku verifies well and reports honestly. Without a second opinion, though, it misses design-level and concurrency issues that its own tests don't exercise. In this run CodeRabbit (and Copilot) supplied that second opinion as well as Opus could, and Haiku acted on it reliably. The cost picture is in TOKEN_COST.md: nearly all of the spend is Opus coordinating over a long, rate-limited day, not Haiku's work.
