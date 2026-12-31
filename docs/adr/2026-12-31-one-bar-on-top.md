# One dark bar on top of every page

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

The new designs have a dark bar on top of each page. It says where someone is and what to do next, and it has the
button for it. Before that, every page had a white header with its name, and some had steps, tabs or a sprint's stages
in a look of their own.

## Decision

- **Every signed-in page has the bar.** `PageHeader` draws it, so a page without a new design gets it with nothing else
  changed. `TopBar` is for a page with steps or one thing to do now, and `ThinBar` for a step that people work in.
- **The bar is dark in both themes.** Its background is the `bar` token, and what's in it is inside a `.dark`. So buttons
  and links work in it as they are, and no component has a second look for the bar.
- **The page draws it, and the layout makes room.** It's the first thing in `main`, and a shadow makes it as wide as
  the screen. A page knows its steps, and the root layout doesn't.
- **The menu is behind the button in the header, on every page with a bar.** The bar needs the width. Which pages
  someone has still comes from `lib/nav/menu.ts` ([one menu](2026-12-30-one-menu.md)).

## Consequences

- Something that was above a page's title, like a row of pages, goes right under the bar.
- Going to another page from the menu takes one press more on a computer.
- A page can't have two of them, and one inside a column would cover what's beside it.

## Alternatives considered

- **The bar in the root layout.** Then each page has to hand its title and its steps up to it.
- **The menu beside the page, under the bar.** The chart of a sprint and the wide tables need that room.
