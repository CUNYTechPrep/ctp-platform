# shadcn/ui on Tailwind CSS v4 with components copied into the repo

- **Status:** Accepted. The planned stories came with [Storybook 11 with its Vitest integration for component and page tests](2026-12-19-storybook-with-vitest-browser-mode.md).
- **Date:** 2026-12-19

## Context

Every page of the platform is built from the same parts: buttons, inputs, forms,
dialogs, menus, tabs, avatars. They have to be accessible (keyboard use, focus,
screen readers), look the same across features, and work in light and dark mode.
The platform runs React Server Components on Workers, so the UI kit must not
need client-only runtime setup for every component.

## Decision

We build UI from [shadcn/ui](https://ui.shadcn.com) components, styled with
Tailwind CSS v4. shadcn/ui copies component source into the repo
(`components/ui/`), so the code is ours to read and change. The components sit
on Radix UI primitives for the behaviour that is hard to get right (focus
management, keyboard handling, ARIA). Colours, radius and fonts are CSS variables
(tokens) in `app/globals.css`, mapped to Tailwind with `@theme inline`.

Evidence in the repo:

- `components.json` configures shadcn: style `new-york`, `rsc: true`,
  `tailwind.cssVariables: true`, lucide icons, aliases under `@/components`.
- `components/ui/` holds 22 generated components (button, dialog, dropdown-menu,
  form, select, sheet, tabs, tooltip and others).
- `package.json` lists `tailwindcss` and `@tailwindcss/vite` (v4) and the
  `@radix-ui/react-*` packages the components use.
- `app/globals.css` defines the tokens: `:root` for light, `.dark` for dark,
  and `@custom-variant dark` for class-based dark mode.
- `components/ctp/` holds CTP components built on the `ui` layer (see
  `docs/design-system.md`).
- Components that need state or browser APIs are marked `"use client"`; the
  rest are server components.

## Consequences

### Positive

- The code is in the repo, so a fellow can read how a button or dialog works
  and change it without waiting on a library release.
- Radix supplies the accessibility behaviour. Overlays (dialog, sheet, dropdown,
  tooltip) use Radix primitives.
- Tokens drive every colour. Light and dark mode come from one set of variables,
  and `pnpm check:contrast` (`scripts/check-contrast.mjs`) checks that the
  listed text pairs meet WCAG AA (4.5:1) in both modes. Pairs not on that list
  are not checked.
- Components are plain React and Tailwind, so they run as server components
  where they do not need state.

### Negative

- We own the components. Upstream fixes are not applied automatically; they
  must be pulled in by hand.
- `components/ui/` is generated code. Changes should be kept to what is needed
  to compile or lint, and CTP-specific wrappers belong in `components/ctp/`.
- The shadcn CLI could not reach `ui.shadcn.com` in the build environment. The
  current components were written from the upstream registry JSON in
  `shadcn-ui/ui` (commit `b37b8de`). The only change from upstream is the import
  path in `form.tsx`. `docs/design-system.md` records this.
- Tailwind classes must appear as literal strings. Class names built from
  variables (for example `bg-role-${role}`) are not generated, so role classes
  are written out in full.

### Follow-ups

- When registry access is available, re-run `pnpm dlx shadcn@latest add <name>`
  for each component and diff it against upstream.
- Storybook stories and a11y tests for these components are planned (PLAN.md
  step 7).

## Alternatives considered

- **MUI.** A large, complete component set with its own styling system (Emotion
  or similar). Rejected because its theme and styling model sit apart from
  Tailwind and CSS variables, and its runtime styling is awkward with Server
  Components.
- **Chakra UI.** Accessible components with a theme object. Rejected for the
  same reasons as MUI, and because the components are packaged, so they cannot
  be changed in place.
- **Mantine.** Broad component set with its own styling and theming. Rejected
  for the same reasons: a second styling system alongside Tailwind.
- **Plain Tailwind.** No component library: every dialog, menu and tab written
  from scratch. Rejected because the accessibility work (focus, keyboard, ARIA)
  would be repeated per component and would be easy to get wrong.
