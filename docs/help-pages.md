# Help pages

`/docs` is how people learn to use the platform. The pages are in `content/docs`,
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
| `program` | Fellows, staff, TAs and instructors. For the design system |

This is a filter and not a lock, except for `program`: those pages answer 403 to everyone else. The files are public, and a link to a page opens for
anyone signed in. Never put a real person, a real homework problem, a hint or a secret in one.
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
