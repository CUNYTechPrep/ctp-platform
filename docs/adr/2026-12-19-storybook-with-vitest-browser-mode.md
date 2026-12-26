# Storybook 11 with its Vitest integration for component and page tests

- **Status:** Accepted. The catalogue is now on the platform: [The design system pages show the stories, with an explanation for each component](2026-12-26-design-system-from-stories.md).
- **Date:** 2026-12-19

## Context

The platform has unit tests for `lib/` and `scripts/` (node, no browser) and the
page-error gate (Playwright, every route, in the build). Nothing tested a
component's behaviour or its accessibility in a real browser, in both colour
themes. CLAUDE.md requires stories with accessibility checks in light and dark,
and interaction tests for anything a user clicks or types into.

Constraints that shaped the choice:

- The app runs on vinext, not Next.js. There is no `next` package
  (see [Next.js App Router API via vinext on Cloudflare Workers](2026-12-19-vinext-on-cloudflare-workers.md)), so framework presets that expect the real `next` cannot be used.
  The components import `next/link`, `next/navigation` and similar modules.
- Pages read the database on the server, so stories must render their
  presentational parts.
- Chromium is already installed for the gate (Playwright 1.63.0).
- The Worker runtime and the app build (`vite.config.ts` with vinext and the
  Cloudflare plugin) must not be loaded by Storybook.

## Decision

We use **Storybook 11** on **`@storybook/react-vite`**, with:

- **`@storybook/addon-vitest`**. Every story is a Vitest test. Tests run in
  **Vitest browser mode** (`@vitest/browser-playwright`, the existing Chromium).
  `vitest.storybook.config.ts` has one project per theme (`stories-light`,
  `stories-dark`). Each story runs in both.
- **`@storybook/addon-a11y`** with `parameters.a11y.test: 'error'`, so an axe
  violation fails the test in that theme.
- **Its own Vite config** (`.storybook/main.ts`, `viteConfigPath: null`). It adds
  Tailwind v4 and the `@/` alias and aliases `next/link`, `next/navigation` and
  `lib/auth/client` to mocks in `.storybook/mocks/`. The vinext and Cloudflare
  plugins are not loaded.
- **Unit tests unchanged** in their own config (`vitest.config.ts`, `pnpm test`).
  `pnpm test:all` runs both.

Details, how to write a story and how the theme works: [docs/storybook.md](../storybook.md).

## Consequences

### Positive

- Components and page UI are tested in a real browser, in light and dark, with
  axe and with interaction tests (`play` functions). A dark-only contrast
  violation fails CI (checked by injecting one; see docs/storybook.md).
- The test browser is the one the page gate already uses. No second browser install.
- Stories are also a catalogue: `pnpm storybook` shows every component state.
- No `next` package is needed. Mocks are small and in the repo.

### Negative

- Mocks for `next/*` and the auth client are hand-written. A new `next/*` import
  in a component needs a mock (`.storybook/main.ts`) or the story fails.
- Storybook and its Vitest addon add a large dev dependency set. Their peer
  ranges (Vitest 4 or 5, Storybook 11) move with Vitest; a major bump needs a check.
- Storybook's Vite is separate from the app's Vite. Config changes (JSX, plugins)
  must be made in both places, as recorded in `.storybook/main.ts`.
- Some page UI had to be moved into presentational components
  (`sign-in-view`, `directory-view`, `profile-view`, `invitations-view`) so it
  could be rendered without the database. Behaviour did not change.

### Follow-ups

- Visual regression (screenshots) is not part of this step. Add it when the
  design is stable.
- Mobile-width stories rely on the test browser's default viewport. A
  viewport project would double the run.

## Alternatives considered

- **Storybook's `@storybook/nextjs-vite` framework.** Needs the real `next`
  package, which this app does not install ([Next.js App Router API via vinext on Cloudflare Workers](2026-12-19-vinext-on-cloudflare-workers.md)).
- **Storybook's test-runner (Jest with Playwright).** A second test runner next to
  Vitest, and its a11y setup is less direct than the Vitest addon.
- **Testing Library with jsdom under Vitest, no browser.** Fast, but jsdom has no
  layout, no real colour contrast and no real focus behaviour, so the dark-mode
  checks would not be real.
- **Playwright component testing.** Works, but gives no story catalogue and no
  shared stories for the design system.
- **Chromatic.** A hosted visual service. It needs an external account and
  upload, which this project does not use.
