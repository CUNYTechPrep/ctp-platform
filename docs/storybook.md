# Storybook and component tests

Every component the app uses, and the presentational part of every page, has a
story. Each story is also a test: it runs in Chromium (Vitest browser mode) in
**both** the light and the dark theme, and it fails on any axe accessibility
violation. Interaction tests (`play` functions) cover the forms, the theme
toggle and the menus. The decision is in [Storybook 11 with its Vitest integration for component and page tests](adr/2026-12-19-storybook-with-vitest-browser-mode.md).

```
pnpm storybook         Storybook dev server on http://localhost:6006
pnpm build-storybook   static Storybook in storybook-static/ (git-ignored)
pnpm test:stories      every story, in both themes (needs Chromium; no database)
pnpm test              unit tests for lib/ and scripts/
pnpm test:all          pnpm test, then pnpm test:stories
```

**To look at the components, run the platform and open `/dev-help/design`.** It shows these same
stories, with what each component is for ([design-system.md](design-system.md)). Storybook itself
is for running the tests, and for working on one story.

Code: `.storybook/` (config, preview, mocks), `vitest.storybook.config.ts`,
stories in `components/**/*.stories.tsx` (beside the component) and
`stories/pages/*.stories.tsx` (pages).

## Running

- **Storybook needs no database and no `.env`.** Stories never call the server.
- **Chromium** is the one the page gate uses. Playwright finds it through
  `PLAYWRIGHT_BROWSERS_PATH`, or install it once with `pnpm exec playwright install chromium`.
- `.storybook/storybook.lock` is written by the Storybook CLI. Commit it; do not edit it by hand.

## Writing a story

A story file is Component Story Format (CSF 3). Put it next to the component
(`components/ui/badge.stories.tsx`), or in `stories/pages/` for a page.

```tsx
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { Button } from "@/components/ui/button";

const meta = {
  title: "UI/Button",              // "UI/…" components/ui, "CTP/…" components/ctp, "Homework/…" components/homework, "Docs/…" components/docs, "Pages/…" pages
  component: Button,
  args: { children: "Save profile" },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { onClick: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));
    await expect(args.onClick).toHaveBeenCalledTimes(1);
  },
};
```

Rules that the existing stories follow:

- **One story per state that matters**: each variant, disabled, error, pending, empty.
  Use `render` to show several variants in one story when they are small.
- **Every story is a test**, so a story with no `play` still checks rendering and
  axe. Add a `play` when a user can click or type.
- **Import from `storybook/test`**, not `vitest`, so the file also runs in the
  Storybook UI.
- **Radix overlays render in `document.body`.** Query them with
  `within(document.body)`, not the canvas.
- **Wait for animations.** Dialog, menu, tooltip and toast content fades in. Use
  `await waitFor(() => expect(el).toBeVisible())` rather than a plain `toBeVisible()`.
- **Close overlays at the end of a play function** (Escape, or wait for the list to
  unmount). The accessibility check runs after `play`. An open Radix menu hides
  the page with `aria-hidden`, which axe reports as a violation of the closed page.
- **Stories do not navigate.** Anything that would change `window.location`
  (for example sign-out) is not played; check the call, not the navigation.
- **No real network.** Stub `fetch` with `createFetchStub` (see below) and never
  let a story call an API.

## Theme

- The toolbar has a **Theme** global (`light` or `dark`). The decorator in
  `.storybook/preview.tsx` wraps each story in the app's own `ThemeProvider`
  (`components/ctp/theme-provider.tsx`, next-themes). That puts `dark` on `<html>`
  exactly as the app does, and the story's background is `bg-background`, so axe
  measures contrast against the real page colour.
- The **Vitest projects pin the theme**: `stories-light` and `stories-dark` set
  `initialGlobals: { theme }` in `vitest.storybook.config.ts`. Every story therefore
  runs once per theme with no change to the story.
- The decorator clears the stored theme (`ctp-storybook-theme`) at the start of
  each story, so a toggle in one story does not change the next.
- `ThemeToggle` stories read the starting theme and check the flip, so the same
  play function passes in both projects.

## Accessibility in both themes

- `preview.tsx` sets `parameters.a11y.test = 'error'`. Any axe violation fails
  the story's test, in the project (theme) where it occurs.
- The addon runs the full axe rule set. **No axe rule is disabled** in this
  repository. If one ever has to be, disable it for one story (`parameters.a11y.config`
  on that story), justify it in a comment, and add it to the list below.
  - Disabled rules: none.
- To check that the dark theme really is checked, see "Evidence" below.

## Interaction tests and stubs

Play functions cover, at least:

- the profile editor: a bad link is rejected, the fix is accepted, and the save
  sends the corrected body (`stories/pages/profile-editor.stories.tsx`);
- sign-in: email validation, the request, pending and refused states, and the
  GitHub button (`stories/pages/sign-in.stories.tsx`);
- the theme toggle flips `.dark` and its label (`components/ctp/theme-toggle.stories.tsx`);
- the user menu, with the admin link only for staff (`components/ctp/user-menu.stories.tsx`);
- the admin invitation form: a blocking error disables submit, the fix re-enables
  it, and submit sends the right body (`stories/pages/invitation-form.stories.tsx`).

Test helpers in `.storybook/mocks/`:

- `fetch-stub.ts`: `createFetchStub(respond)` replaces `fetch` while a story runs.
  Use it from `beforeEach` (`meta.beforeEach: stub.install`) and change the answer
  in a play function with `stub.spy.mockImplementation(...)`.
- `auth-client.ts`: stands in for `lib/auth/client` (see below). Each method is a
  spy that resolves with no error. Use `mockImplementationOnce` for a failure.
- `next-navigation.ts`: `routerMock` (push, refresh, ...) is a set of spies, and is
  cleared before each story by the `beforeEach` in `preview.tsx`.

## `next/*` and vinext

The app runs on vinext, so `next` is not installed, and Storybook's Next.js
framework cannot be used. Storybook uses `@storybook/react-vite` with its own Vite
config (`.storybook/main.ts`), which is set with `viteConfigPath: null`. That keeps
the vinext and Cloudflare plugins out of Storybook.

Aliases in `.storybook/main.ts` replace the modules the components import:

| Import | In Storybook | Notes |
| --- | --- | --- |
| `next/link` | `mocks/next-link.tsx`: an `<a href>` | No prefetch, no client routing. |
| `next/navigation` | `mocks/next-navigation.ts` | `useRouter()` returns `routerMock`; `usePathname()` returns the story's `parameters.pathname` (default `/`); `redirect`/`notFound` throw. |
| `@/lib/auth/client` | `mocks/auth-client.ts` | Spies that resolve with no error. |
| `@/` | the repo root | As in `tsconfig.json`. |

`next/headers` is used only by server code (`lib/auth/session.ts`), which no
story imports. Add a mock to `main.ts` before a story needs it. The Tailwind v4
plugin, `app/globals.css` (with the bundled fonts) and the `@/` alias are loaded
in `main.ts` and `preview.tsx`.

**JSX and TypeScript.** `tsconfig.json` keeps `jsx: "preserve"` for Next's
conventions, so both Vitest (`oxc` in `vitest.storybook.config.ts`) and the
Storybook build (`oxc` in `main.ts`) set the automatic JSX runtime explicitly.
Without it the build fails on TypeScript in story files.

**Pre-bundled packages.** `main.ts` lists the packages the stories use. Without
the list, Vite can find one mid-run, reload the page, and load a second copy of
React into the iframe.

## Pages

Pages that read the database cannot run in Storybook. Their content is in a
presentational component that the page renders, and the stories render that
component with fixture data:

| Page | Presentational component | Stories |
| --- | --- | --- |
| `app/sign-in` | `app/sign-in/sign-in-view.tsx` | `pages/sign-in` |
| `app/sign-in/check-email` | `app/sign-in/check-email/check-email-view.tsx` | `pages/check-email` |
| `app/sign-in/confirm` | `app/sign-in/confirm/confirm-view.tsx` | `pages/confirm-sign-in` |
| `app/invite` | `app/invite/invite-view.tsx` | `pages/invite` |
| `app/homework/review/[id]` | `work-view.tsx` | `pages/fellow-work` |
| `app/me` and its pages | `dashboard-frame.tsx`, `overview.tsx`, `advancement/advancement-view.tsx`, `badge-switches.tsx` | `pages/dashboard`, `pages/badge-switches` |
| `app/me/authenticator` | `authenticator-view.tsx` | `pages/own-authenticator` |
| `app/me/profile` | `profile-editor.tsx`, `avatar-uploader.tsx` (client components, rendered directly), `signing-in.tsx` | `pages/profile-editor`, `pages/avatar-uploader`, `pages/signing-in` |
| `app/syllabus`, `app/class-docs` and their pages | `syllabus-view.tsx`, `show/show-view.tsx`, `[page]/class-page-view.tsx` | `pages/class-docs` |
| `app/me/team`, `/others`, `app/me/teams` | `team/team-view.tsx`, `board-view.tsx`, `recap/recap-view.tsx` | `pages/teams-progress` |
| `app/me/teams/work`, `app/me/teams/work/[team]` | `work-view.tsx`, `team-view.tsx` | `pages/team-notes`, `pages/team-plan` |
| `app/me/sprint`, `/standup`, and the sprint on `app/me/teams/work/[team]` | `sprint-view.tsx`, `plan-view.tsx`, `sprint-of-team.tsx`, `components/team-plan/issues-card.tsx` | `pages/team-plan`, `pages/standup` |
| `app/me/sprint/teams` | `any-sprint-view.tsx` | `pages/any-sprint` |
| `app/me/sprint/finish` | `finish/finish-view.tsx` | `pages/team-plan` |
| `app/me/sprint/planning`, `/roles`, `/start` | `planning-steps.tsx`, `components/team-plan/pick-work.tsx` | `pages/plan-sprint`, `components/team-plan/pick-role` |
| `app/me/sprint/planning`, with the board | `planning-steps.tsx`, `board.tsx`, `card-on-board.tsx`, `card-form.tsx`, `suggestions.tsx` | `pages/planning-board` |
| `app/me/sprint/planning/all-teams` | `SharedIssuesPage` in `planning-steps.tsx`, `components/team-plan/shared-backlog.tsx` | `pages/shared-backlog` |
| `app/me/sprint/planning/new` | `new-issue-view.tsx`, `components/team-plan/new-issue.tsx` | `pages/new-issue` |
| `components/team-plan` | `timeline.tsx`, which is on Your team and on Teams, This week | `pages/timeline` |
| `app/me/sprint/roles/[role]` | `role-badge-view.tsx` | `pages/team-goals` |
| `app/teaching/live-coding` | `live-coding-view.tsx` | `pages/live-coding` |
| `app/teaching/projects`, `app/homework/week/[week]/[slug]` for a pitch | `projects-view.tsx`, `picks/[id]/picks-view.tsx`, `components/pitches/pitch-and-vote.tsx` | `pages/project-pitches` |
| `app/projects/[id]` | `app/projects/[id]/project-view.tsx` | `pages/project` |
| `app/people/[id]` | `app/people/[id]/profile-view.tsx` | `pages/public-profile` |
| `app/directory` | `app/directory/directory-view.tsx` | `pages/directory` |
| `app/admin/invitations` | `invite-view.tsx`, `invitations-table.tsx`, `sent/sent-view.tsx`, `invitation-form.tsx`, `import-form.tsx`, `email-invitations.tsx` | `pages/invitations-admin`, `pages/invitation-form`, `pages/invitation-import`, `pages/email-invitations` |
| `app/admin/people` | `people-frame.tsx`, `people-view.tsx`, `take-off-staff.tsx`, `closed/[id]/closed-account-view.tsx` | `pages/admin-people`, `pages/closed-account` |
| `app/fellows`, `app/fellows/[id]` | `fellows-view.tsx`, `fellow-view.tsx`, `parts-view.tsx` | `pages/fellows`, `pages/fellow`, `pages/fellow-parts` |
| `app/admin/tokens` | `overview-view.tsx`, `usage-view.tsx`, `code-use-view.tsx`, `limits-form.tsx`, `homework-use-view.tsx`, `voices/voices-view.tsx`, `backends/backends-view.tsx` | `pages/tokens-overview`, `pages/tokens-usage`, `pages/code-use`, `pages/router-limits`, `pages/token-use`, `pages/router-voices`, `pages/model-accounts` |
| `app/platform` | `platform-frame.tsx`, `platform-view.tsx` | `pages/platform` |
| `app/platform/flags` | `flags-view.tsx`, `flag-controls.tsx`, `test-controls.tsx`, `who-gets-it.tsx` | `pages/flags` |
| `app/platform/experiments` | `experiments-view.tsx` | `pages/experiments` |
| `app/admin/audit` | `audit-view.tsx` | `pages/admin-audit` |
| `app/design-system/code-runner/checks` | `runner-checks.tsx` | `pages/runner-checks` |
| 403, 404, 500 | `app/forbidden.tsx`, `app/not-found.tsx`, `app/error.tsx` | `pages/forbidden`, `pages/not-found`, `pages/error-boundary` |

The homework pages are built from `components/homework/`, with the stories beside each component.

The extracted components take plain values. The page still does the access check
and the query, and computes the values it passes in. The page-error gate and the
unit tests cover those pages.

## CI

Two parts of the checks are for the stories ([tests.md](tests.md#on-github)):

- `pnpm test:stories --shard 1/2` and `2/2`: every story, both themes, with axe and the interactions.
- `pnpm build-storybook`: the static build, so a story that does not compile fails.

## Evidence (how the checks were shown to fail)

Recorded when this was set up. The raw run output is kept outside the repository:

- **Dark-only contrast violation.** A `dark:` text colour with low contrast was
  added to `SiteFooter`. The `stories-dark` test failed with `color-contrast`
  and `stories-light` passed. The component was reverted.
- **Broken interaction.** `ThemeToggle` was changed to always set the dark theme.
  The `Switches Theme` test failed in both projects. The component was reverted.
- **Real defect found by the checks.** The user menu's trigger had an `aria-label`
  that left out its visible avatar initials (`label-content-name-mismatch`). It is
  fixed in `components/ctp/user-menu.tsx`.

## Limits

- Stories render at the test browser's default viewport, which is wider than the
  `md` breakpoint. The mobile navigation button is checked as present, not
  clicked. Its Sheet is covered by the `UI/Sheet` story.
- No visual (pixel) comparison. Screenshots were reviewed by hand in both themes.
- Storybook's dev server and the page-error gate both serve the app. They do not
  replace each other: the gate checks real routes against the seed; stories check
  components with fixtures.
