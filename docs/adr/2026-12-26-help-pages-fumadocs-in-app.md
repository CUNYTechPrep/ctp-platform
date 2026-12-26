# Help pages live in the app, with Fumadocs for content and search

- **Status:** Accepted. The design system pages are closed to people outside the program: [The design system pages show the stories, with an explanation for each component](2026-12-26-design-system-from-stories.md).
- **Date:** 2026-12-26

## Context

People need short pages on how to use the platform. The pages should show the
platform's own parts, follow who can use what, and run on vinext on Cloudflare
Workers. `docs/` is for the people who build the platform.

## Decision

The help pages are MDX files in `content/docs`, served by the app at `/docs`. We
use `fumadocs-mdx` to compile them and `fumadocs-core` for the page tree and the
search. The look is our own design system, so we don't use `fumadocs-ui`.

- **Signed-in people only**, guests aside. The menu and the search show the pages for
  the reader's role and section. That's a filter for what's relevant and not a lock:
  the files are in a public repo, and a link to any page opens.
- **Examples are our real components with made-up data.** Demos press the real
  buttons. They never make a request, and a story fails if one does.

## Consequences

### Positive

- An example changes with the feature, and a demo's story fails when a button it
  presses gets a new name.
- One deploy, one sign-in and one look.

### Negative

- Two more packages, and their versions have to keep working with vinext and Vite.
- The page text and the search index are part of the Worker, so it gets larger.
- The words on a page can still go out of date. Whoever changes a feature changes its page.

### Follow-ups

- None.

## Alternatives considered

- **Nextra.** It is built as a plugin for Next.js's own config, which vinext doesn't use.
- **`fumadocs-ui`.** It brings a second design system, with its own colors and parts.
- **A separate site (Starlight, VitePress).** It couldn't use our components or
  know who is signed in without more work, and it would be a second deploy.
- **`@mdx-js/rollup` alone.** It compiles MDX, and we'd write the page tree and the search ourselves.
