# The design system pages show the stories, with an explanation for each component

- **Date:** 2026-12-26
- **Status:** Accepted. The pages moved to the [development help](2026-12-27-development-help-only-on-your-own-computer.md), which a deployed platform doesn't have.

## Context

The design system page was written by hand. The same components also had stories in
Storybook, so every example was written twice, and the page fell behind: it never got
the code editor or anything else from the homework. Storybook has everything, but
nobody opens it to browse, and it isn't on the platform.

## Decision

- The design system is four help pages (`content/docs/design-*.mdx`). Each component has a
  heading, what it's for and when not to use it, and `<Stories of="button" />`.
- `Stories` imports the component's own story file and shows it. There are no other examples.
- Tests aren't part of it. A small Vite plugin swaps `storybook/test` for a stand-in, so no
  test library goes into the app. Storybook stays, to run every story as a test.
- A test fails when a component with stories has no explanation, and when a story on the
  pages could reach the platform.
- **Show code** on each example is made from the story too, when the app is built. It isn't written
  by hand anywhere, so it can't differ from what the example shows.
- The pages are locked to the people in the program, unlike the other help pages.

## Consequences

- An example is written once, and it's tested in light and dark with the accessibility checks.
- The pages get the help menu, the search and the phone layout for free.
- Story files are now part of the app. They load only on these pages, when a component is
  nearly in view. The Worker gets about 5% bigger.
- Stories that save, ask the platform for something or sign people out aren't shown. There
  are eight files like that.
- `/design-system` is gone. The code runner stays at `/design-system/code-runner`.

## Alternatives considered

- **Put Storybook itself on the platform.** A second site with its own look and menu, its own
  sign-in problem, and no place for our words in the help search.
- **Move the examples into files that both use.** Every story would be split in two. It's
  the way back if the plugin ever gets hard to keep.
- **Add each component to the page by hand.** That's how the code editor went missing.
