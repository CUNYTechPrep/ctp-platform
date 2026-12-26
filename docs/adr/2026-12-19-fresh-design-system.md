# A fresh CTP design system on top of shadcn/ui

- **Status:** Accepted. The showcase page is replaced by [The design system pages show the stories, with an explanation for each component](2026-12-26-design-system-from-stories.md). Recruiters and guests have no role colour since [Accounts by invitation only](2026-12-25-accounts-by-invitation-only.md).
- **Date:** 2026-12-19

## Context

[shadcn/ui on Tailwind CSS v4 with components copied into the repo](2026-12-19-shadcn-ui-design-system.md) chose shadcn/ui as the set of components
the platform is built from. shadcn/ui gives generic parts (button, dialog, form),
but the platform needs its own vocabulary: seven roles that must look the same
everywhere, program-specific pieces such as a role badge, a page header and a
site header, and a visual identity for CUNY Tech Prep. Accessibility and theming
must be controlled by the platform, in light and dark mode. The components must
also work as React Server Components on Workers.

## Decision

We build a CTP design system ourselves, on top of the shadcn/ui components:

- **Tokens.** Colours, radius and fonts are CSS variables in `app/globals.css`,
  with light and dark values. Brand, warm accent, semantic colours, and the seven
  role colours (`--role-*`) are defined there, and only there.
- **Role colours** are the same in light and dark mode, so a role looks the same
  everywhere.
- **CTP components** in `components/ctp/`, built from `components/ui/`: `RoleBadge`,
  `PageHeader`, `EmptyState`, `UserAvatar`, `SiteHeader`, `SiteFooter`,
  `ThemeProvider`, `ThemeToggle`, `UserMenu`.
- **A showcase page** at `/design-system` (`app/design-system/`) that shows the
  surface and accent colour tokens, the role colours, the type scale, and most
  components in light and dark mode. It has no demo for `Popover` or
  `Separator`, and it does not show `SiteHeader`, `SiteFooter` or `UserMenu`.
  New colours or patterns go into the tokens and the showcase first, not into
  one feature page (`CLAUDE.md`).
- **Contrast checks.** `scripts/check-contrast.mjs` (`pnpm check:contrast`) checks
  a fixed list of text-on-surface pairs in both modes against WCAG AA, plus
  input borders at 3:1. Pairs not on the list are not checked.

Reasons:

1. **Vocabulary.** Roles and program parts are the platform's own; no outside
   system has them.
2. **Control.** The platform decides how colour, focus and contrast work in
   light and dark mode, and can check them in the repo.
3. **Server components.** CTP components are plain components that render on the
   server by default, and mark `"use client"` only where they need state or
   browser APIs (`docs/design-system.md`).

Evidence in the repo:

- `app/globals.css`: `:root` and `.dark` token blocks, the role colour tokens,
  and `@custom-variant dark`.
- `components/ctp/role-badge.tsx` writes its classes out in full, because
  Tailwind only generates literal class names.
- `components/ctp/theme-provider.tsx` and `theme-toggle.tsx`: class-based dark
  mode through `next-themes`.
- `app/design-system/page.tsx`, `overlays.tsx` and `profile-form.tsx`: the
  showcase and its client demos.
- `docs/design-system.md`: the token list, role contrast ratios and conventions.

## Consequences

### Positive

- Role colours and program components are defined once, and every feature gets
  them for free.
- Light and dark mode come from one set of tokens. Contrast is checked by a
  script, not by eye.
- The showcase gives reviewers one page to check a design change in both modes.
- Components that do not need the client render on the server, which suits
  Workers.

### Negative

- The platform owns the design system, so it must maintain it. Each new pattern
  needs a token or component, a showcase entry, and a contrast check.
- Changes to shared tokens affect every page. That is the point, but it needs
  review.
- Stories and Vitest browser tests for the components are not yet in place
  (PLAN.md step 7), so the showcase is the only visual check today.

### Follow-ups

- Add Storybook stories with a11y checks in light and dark (`CLAUDE.md`, definition
  of done, item 4), once step 7 lands.
- Check the UI at desktop and mobile widths in both modes for each new feature.
- Keep `docs/design-system.md` in step with the token list.

## Alternatives considered

- **Adopt an existing design system as-is.** A complete set of components and
  themes from another project. Rejected because it would not carry the role
  colours or the program's components, and its theming and accessibility choices
  would be set by someone else.
- **Style each page ad hoc.** Each feature picks its own colours and spacing.
  Rejected because the roles would look different on each page, contrast would
  drift, and dark mode would be added page by page.
