# Help pages

`/docs` is how people learn to use the platform, and every platform has it. For building it there's [development help](#development-help), only on your own computer, and what a class needs is in the [class docs](class-docs.md). The pages are in `content/docs`,
one MDX file each. Why it's built this way:
[Help pages live in the app, with Fumadocs for content and search](adr/2026-12-26-help-pages-fumadocs-in-app.md).

## Adding or changing a page

1. Write `content/docs/<name>.mdx`. `title`, `description` and `for` are required.
   The description is the TL;DR at the top.
2. Put its name in `content/docs/meta.json`, under the right heading.
3. Try each step in the running platform before you write it down.

`for` is who the page is for (`lib/docs/audience.ts`):

| `for` | Who gets it in their menu and search |
| --- | --- |
| `members` | Everyone signed in |
| `homework` | Fellows, TAs and instructors in a section |
| `reviewers` | TAs and instructors in a section now |
| `instructors` | Instructors |
| `staff` | CTP staff |

A page for two of them names both: `for: [staff, instructors]`.

This is a filter and not a lock. The files are public, and a link to a page opens for
anyone signed in. Never put a real person, a real homework problem, a hint or a secret in one.
The help icon next to a key action (`components/ctp/help-icon.tsx`) goes to the part named in `lib/docs/help-for.ts`. Change it there when you change a heading.

Link only to pages that the same readers have in their menu. A test checks that.

Running text is `max-w-reading` wide (`app/globals.css`), about 68 characters a line. Demos and examples get the whole column.

## Examples and demos

A page can use what `components/docs/docs-text.tsx` lists, by name: `<StatusList />`.

- **Still examples** are in `components/docs/examples.tsx`. `Example` makes them inert, so
  the caption has to say what they show.
- **Demos** are in `components/docs/demos.tsx`: a scene and a list of steps. A step types in a
  box or presses a button, found by its name. The list has to say everything that happens,
  because screen readers don't get the scene.
- **Never call an API from one**, ours or anyone else's. Pass made-up answers in, and
  give it a story in `demos.stories.tsx`, which fails on any request.

## Development help

`/dev-help` has what you need to build the platform: every file in `docs/`, the decision records and the
[design system](design-system.md). It's for fellows, staff, TAs and instructors, and only when the platform runs
on your own computer or in your Codespace.

- **A file in `docs/` is there by itself**, as it is on GitHub. Its title is the first heading. A new one is in the menu
  under **More** until you give it a place in `lib/dev-help/menu.ts`
- **Links** are written for GitHub. `lib/dev-help/links.ts` turns them into addresses here, and a test checks that each one goes somewhere
- **A Mermaid diagram** is shown as text, with a link to GitHub, which draws it
- **A deployed platform doesn't have any of it.** A build with `CLOUDFLARE_ENV` set gets pages that aren't there instead, and
  stops if a dev doc or a story is in it anyway (`scripts/dev-help/plugin.ts`). So don't import `lib/dev-help`,
  `components/dev-help` or a story from anywhere else. The pages also check it at run time (`requireDevelopmentHelp()`)

Why: [the record](adr/2026-12-27-development-help-only-on-your-own-computer.md).
