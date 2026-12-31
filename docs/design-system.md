# Design system

The CTP design system is shadcn/ui on Tailwind v4, with CTP colour tokens and
three bundled fonts. The look is called Five Boroughs Line. It's in
the [development help](help-pages.md#development-help), at `/dev-help/design`: every component with what it's for and its
live examples. A deployed platform doesn't have those pages, so run it on your own computer to see them.

## Where things live

| Path | What |
| --- | --- |
| `app/globals.css` | All colour, radius and font tokens (light `:root`, dark `.dark`), `@theme inline` mapping to Tailwind, base styles |
| `components/ui/` | shadcn/ui components. Generated code; change only what the build or the look needs |
| `components/ctp/` | CTP components: `RoleBadge`, `TopBar`, `ThinBar`, `PageHeader`, `PageTabs`, `PageCard`, `SprintRoom`, `LinkRows`, `Meter`, `ChoiceCards`, `ChatPanel`, `QuietBox`, `HistoryList`, `EmptyState`, `UserAvatar`, `FellowBadges`, `RouteList`, `RouteLine`, `WeekLine`, `ProfileCard`, `PeopleList`, `Combobox`, `TagInput`, `StackedDays`, `QuotaGraph`, `KeyLimits`, `ChangeMenu`, `ListTable`, `PreviousNext`, `More`, `FoldOnPhone`, `AppLink`, `NameNotice`, `WhoSeesIt`, `PartnerNotice`, `SiteHeader`, `SiteFooter`, `UserMenu`, `ThemeProvider`, `ThemeToggle` |
| `components/homework/` | The homework pieces: code editor, hints, interviewer chat, drawings, the TA's grid ([homework.md](homework.md)) |
| `lib/roles.ts` | `Role` union, `ROLES`, `ROLE_LABELS`, `isRole()`. Plain TypeScript, no Prisma |
| `lib/utils.ts` | `cn()` (clsx + tailwind-merge) |
| `components.json` | shadcn configuration (new-york style, RSC, Tailwind v4 CSS variables, lucide icons) |
| `scripts/check-contrast.mjs` | Contrast check for the tokens in `globals.css` (`pnpm check:contrast`) |
| `content/dev-help/design/*.mdx` | The pages: what each component is for, with `<Stories of="button" />` under it |
| `components/dev-help/story-examples.tsx` | Shows the stories on those pages |
| `app/design-system/code-runner/` | The code runner, to try it and to check a browser |

## Adding a component to the pages

1. Write its stories, beside the component ([storybook.md](storybook.md)).
2. In the page for its folder in `content/dev-help/design`, add a heading, a few lines on what it's for and when
   not to use it, and `<Stories of="its-file-name" />`. A test fails until it's there.
3. If the component saves something, asks the platform for something or signs people out, leave it
   out in `components/dev-help/story-examples.tsx` instead. The same test finds those.

What to know about the examples:

- They're the real stories, without their tests. `storybook/test` is a stand-in in the app
  (`scripts/stories/plugin.ts`), and `beforeEach` still runs.
- A file with a `beforeEach`, or with more than five stories, shows one at a time.
- **Show code** has the import and the JSX, made from the story when the app is built
  (`scripts/stories/code.ts`). Tests and stand-ins are left out, and long data becomes `declare const`
  with its type, so give the data in a story a type.
- `parameters: { about: "…" }` is a line above the example. Say what to try, and say it when a
  reply is written already or when nothing is meant to change.
- Tests don't run here, so an example has to work by itself. Set written replies in `beforeEach`,
  not in `play`. A test fails when two examples in a file start the same.
- A story that's only a test gets `tags: ["!design-system"]`. One that changes the browser itself
  to get ready, with `spyOn`, has to have it.
- Links to made-up people or homework use `AppLink` (`components/ctp/app-link.tsx`), so nothing is
  loaded for them.

## Tokens

Every colour is a CSS variable in `app/globals.css`, in hex (role colours are in oklch). Tailwind classes are
generated from them in `@theme inline`, so `bg-primary`, `text-muted-foreground`
and `border-border` work everywhere.

- **Surfaces:** `background`, `card`, `popover`, `muted`, `secondary`, `accent`
- **Brand:** `primary` (subway line blue) with `primary-foreground` and `primary-hover`; `link`; `ring`
- **Warm accent:** `accent` (a soft orange tint, for hover and tint surfaces) and `highlight` (solid yellow, for one callout per view)
- **Semantic:** `destructive`, `success`, `warning`, `info`, each with a `-foreground`, and `attention` for words that say something is late or waits for someone
- **The bar:** `bar`, the dark background on top of every page. What's in it is inside a `.dark`, so it gets the tokens of the dark theme in both themes. `check:contrast` checks those on it too
- **Charts and sidebars:** `chart-1` to `chart-5`, `sidebar`
- **Radius:** one `--radius` value (0.75rem) with `radius-sm/md/lg/xl` derived from it. A `PageCard` is `rounded-2xl`, and a box in it `rounded-xl`; buttons and badges are `rounded-full`. A checkbox is 4px, because `rounded-sm` would make it a circle, like a radio button

Fonts are bundled from npm with `@fontsource-variable/inter` (body, `--font-sans`),
`@fontsource-variable/outfit` (headings, `--font-heading`) and
`@fontsource-variable/jetbrains-mono` (code, `--font-mono`). Nothing is loaded from
a CDN or Google Fonts. Ligatures are off in code, so `!=` looks like what was typed.

## Logo

The CTP logo is in `public/` in three sizes, made from one 868 x 868 file: `ctp-logo.png` for the menu bar, `favicon.ico`
(16, 32 and 48) and `apple-touch-icon.png`. Don't redraw or crop it. It has the name in it, so next to the name it gets an empty `alt`.

## Role colours

Each role that comes with an account has `--role-<name>` and `--role-<name>-foreground`, exposed as
`bg-role-<name>` and `text-role-<name>-foreground`. Role colours are the same in
light and dark mode, so a role looks the same everywhere.

| Role | Token | Text on role colour |
| --- | --- | --- |
| Fellow | `--role-fellow` | 6.64:1 |
| Mentor | `--role-mentor` | 8.96:1 |
| Alumni | `--role-alumni` | 7.81:1 |
| Staff | `--role-staff` | 14.22:1 |
| EPL Partner | `--role-epl-partner` | 8.64:1 |

Ratios come from `pnpm check:contrast` (WCAG 2.x). Every text-on-surface pair
on its list meets AA (4.5:1) in both modes. Lowest pairs: `primary` on `muted`
5.18:1 (light) and 5.90:1 (dark), `success` on `background` 5.37:1 (light),
`destructive` on `background` 5.46:1 (light). Input borders and chart colours
meet 3:1; the lowest is `input` on `background`, 3.18:1 (light).

Use `RoleBadge` for role labels. Its classes are written out in full in the
component, because Tailwind only generates classes it can see as literal
strings. Do not build `bg-role-${role}` from a variable.

Each component has stories (`*.stories.tsx`, beside the component). The stories
are browser tests in both themes, with accessibility checks; see
[docs/storybook.md](storybook.md).

## Route line

`RouteLine` and `LineStop` draw a few stops across, and down on a phone, like the levels on Your advancement.
`RouteList` and `RouteStop` draw steps in order as a subway line, like the homework
in a week. A stop fills in when `done` is set. The line and stops are decoration, so
each row also says in words where it stands, usually with a badge.

`WeekLine` is the subway line of the weeks of a semester, on the syllabus. Each stop is a
link to its week. `large` is for a projector.

## Dark mode

Class-based: `.dark` on `<html>`, with `@custom-variant dark (&:is(.dark *))`.
`ThemeProvider` wraps `next-themes` (defaults to the system setting, storage key
`theme`). `next-themes` puts the class on before first paint with its inline
script. `<html>` has `suppressHydrationWarning` for that script. `ThemeToggle`
reads the resolved theme only after mount, so server and client markup match.

## Adding a shadcn component

With network access to `ui.shadcn.com`:

```bash
pnpm dlx shadcn@latest add <name>
```

The CLI writes to `components/ui/` using `components.json`.

**Caveat for this repo.** In the build environment, `ui.shadcn.com` was blocked
by an egress proxy, so `shadcn add` could not reach the registry. The current
components in `components/ui/` were written from the upstream registry JSON in
`shadcn-ui/ui` (`apps/v4/public/r/styles/new-york`, commit `b37b8de`). Since
then, the look changed `badge.tsx`, `button.tsx` and `checkbox.tsx`, and `form.tsx` imports
its label from `@/components/ui/label`. `components.json` keeps `baseColor` because the CLI
requires it. When registry access is available, re-run `shadcn add` for a
component to diff against upstream.

## Conventions

- **Focused pages come first.** Before you add a page, or a part to one, read [Focused pages](../content/dev-help/design/index.mdx#focused-pages).
- **Server by default.** A component is a server component unless it uses state, effects, browser APIs or a Radix primitive that needs the client. Mark those `"use client"` and keep the client boundary as small as possible.
- **shadcn stays generated.** Put CTP-specific wrappers in `components/ctp/`, not in `components/ui/`.
- **Colours come from tokens.** Use `bg-primary`, `text-muted-foreground` and the role classes. Do not hard-code hex or oklch values in components.
- **Literal Tailwind class names.** Do not build class names with template strings, because Tailwind cannot see them.
- **Roles use `lib/roles.ts`.** It has to match the Prisma `Role` enum, and `lib/roles.test.ts` checks that.
- **Icons:** lucide-react. Mark decorative icons `aria-hidden="true"`. Give icon-only buttons an `aria-label`.
- **Overlays:** dialog, sheet, dropdown and tooltip are shadcn primitives. Sheet and Dialog content need a title, even a visually hidden one.
- **Work pages have the same sides.** What they read or talk to (the problem, the chat) is on the left and what they make (code, a drawing) is on the right. On a phone the left side comes first. The order in the page is the same, for the keyboard and screen readers.
- **Every page has one bar on top.** `PageHeader` for a page with a name, `TopBar` for one with steps or one thing to do now, and `ThinBar` for a step that people work in (`components/ctp/top-bar.tsx`). It's the first thing on the page. It goes to the edge of the screen by itself, and `app/layout.tsx` looks for its `data-top-bar`.
- **One menu, on the left.** Which pages someone has is in `lib/nav/menu.ts`, and nowhere else: the menu, the phone's menu and the list on the dashboard all read it. A new page goes under an entry (`also`) or gets one of its own. A page asks by itself who may open it, and `lib/nav/every-page-db.test.ts` opens every entry for every role.
- **Pages that share an entry have a row of links right under the bar.** Use `PagesFrame` or `PageTabs` (`components/ctp/page-tabs.tsx`). No second menu beside the page.
- **A page that needs the width folds the menu.** Put `data-folds-menu` on its outer element, like the page of a problem. The menu is behind the button in the header then, and the bar goes from edge to edge. A screen for the class has none (`data-plain-screen`). `MENU_BEHIND_BUTTON` in `app/layout.tsx` does it for every page.
- **One way back, above the title.** A page that's in the menu has none. A page that belongs under another one gives `PageHeader` (or `PagesFrame`, `DashboardFrame`) a `back`: a small arrow link with the name of that page, like “Admin”. No “Back to” buttons beside the title. A page that opens from two places goes back to the one they came from.
- **Dates in lists are short.** `shortClassTime()` in `lib/homework/weeks.ts` says “Fri, Jan 1, 3:00 PM”, with the year when it isn't this one. The long form is for the line under the title of a problem, and the bar above it has the short one. A row gives a date only when it differs from its group's.
- **On a phone, a table of people is a list.** Use `ListTable` (`components/ctp/list-table.tsx`) for rows that open something, like people, keys or homework. Each row is a block: the name and how it stands on the first line, gray details under it, and the whole block opens the person. It's one table with another look, never a second copy, and every part has its table role written out, because some browsers stop reading a table as one when its display changes. The columns go in the order that the block reads. A grid that people compare across, like who turned in what, stays a table and scrolls sideways.
- **Toasts:** Sonner, through the `toast` and `Toaster` of `components/ui/sonner.tsx`. An error stays until someone closes it, something works, or the page changes. Call `toast.clearError()` when they try again. The `Toaster` is in the root layout.
- **Stop text where it's still easy to read.** Text and lists stop at `max-w-3xl` and a paragraph at `max-w-prose`. The dashboard's frame does it for every page on it (`READING` in `components/advancement/card.tsx`). A card
  with a column for each week says `wide`, and a page that's mostly tables gives its frame `wide`
- **Say who sees a page once.** One quiet line under the title (`WhoSeesIt quiet`), and a card has its own only where the answer differs. Keep the full words where someone decides something, like turning on a badge or making a key
