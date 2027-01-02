# Help pages

**Help**, at `/docs`, is how people learn to use the platform. How it's built and run is in [Docs](#docs), and what a class needs is in the [syllabus and the class docs](class-docs.md). The pages are in `content/docs`,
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
| `program` | Fellows, TAs, instructors and CTP staff. Nobody else can open it |
| `homework` | Fellows, TAs and instructors in a section |
| `reviewers` | TAs and instructors in a section now |
| `instructors` | Instructors |
| `staff` | CTP staff |

A page for two of them names both: `for: [staff, instructors]`.

This is a filter and not a lock: a link to a page opens for anyone signed in. Only `program` is a lock too. Someone else gets
"not found", also with a link. It doesn't hide the words, because every file here is public on GitHub. So never put a real person, a real homework problem, a hint or a secret in one.
The help icon next to a key action (`components/ctp/help-icon.tsx`) goes to the part named in `lib/docs/help-for.ts`. Change it there when you change a heading.

Link only to pages that the same readers have in their menu. A test checks that.

Running text is `max-w-reading` wide (`app/globals.css`), about 68 characters a line. Demos and examples get the whole column.

## Policies

The pages under **Policies** in the menu are a list: [policies](../content/docs/policies.mdx) for everyone, and two for the program:
[class and homework](../content/docs/class-policies.mdx) and [using AI](../content/docs/ai-policies.mdx). **Policies** in the menu under your name opens the first one.
Two rules of CTP have a page of their own there: [conduct](../content/docs/conduct.mdx) and [missing a class](../content/docs/absences.mdx).

- **A rule lives on the page that explains it.** Here it's a line or two with a link to that page. A test checks that each line has one, and that
  it goes to a part that's there
- **Never make one up.** A rule binds people, so CTP has to have decided it. If you can't find the page that says it, ask staff
- **Change the rule on its own page first,** and its line here in the same pull request

## Examples and demos

A page can use what `components/docs/docs-text.tsx` lists, by name: `<StatusList />`.

- **Still examples** are in `components/docs/examples.tsx`. `Example` makes them inert, so
  the caption has to say what they show.
- **Demos** are in `components/docs/demos.tsx`: a scene and a list of steps. A step types in a
  box or presses a button, found by its name. The list has to say everything that happens,
  because screen readers don't get the scene.
- **Never call an API from one**, ours or anyone else's. Pass made-up answers in, and
  give it a story in `demos.stories.tsx`, which fails on any request.

## Docs

**Docs** in the top bar, at `/dev-help`, has how the platform is built and run: every file in `docs/`, the decision records and the
[design system](design-system.md). Everyone who's signed in can read all of it, partners, mentors and alumni too, also on the live platform.

- **Write for all of them.** Say why a rule is there. Never put in a real person, a secret, or something about fellows or partners that
  their own help pages don't tell them

- **A file in `docs/` is there by itself**, as it is on GitHub. Its title is the first heading. A new one is in the menu
  under **More** until you give it a place in `lib/dev-help/menu.ts`
- **Links** are written for GitHub. `lib/dev-help/links.ts` turns them into addresses here, and a test checks that each one goes somewhere
- **A Mermaid diagram** is shown as text, with a link to GitHub, which draws it
- **Only its own pages and its own search import `lib/dev-help/pages.ts`.** It has all the text, and a test checks it. The examples
  are stories, and they never save, fetch or sign anyone out. A test checks that too (`lib/stories/shown.test.ts`)
- **The code runner's own pages** are only there when the platform runs on your own computer (`requireRunnerPages()`)

Why: [the record](adr/2027-01-02-docs-for-everyone-signed-in.md).
