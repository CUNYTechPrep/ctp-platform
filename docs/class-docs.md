# Class docs

`/class-docs` has the syllabus, the homework guide, the fellow ladder and interview prep of a track, in one semester. It's one
of three sets of docs, next to the [help pages and the development help](help-pages.md).
Why the text is in the database: [the record](adr/2026-12-29-class-docs-in-database.md).

**This repo is public.** Real topics, speakers and texts are only written in the app. `pnpm db:seed` has made-up ones (`lib/dev-data/fake-class-texts.ts`), and never changes one that's there.

## The pages

| Page | What it is |
| --- | --- |
| `/class-docs` | The syllabus. Opens on this week. `?week=`, `?section=` and `?semester=` pick another one |
| `/class-docs/homework-guide`, `/ladder`, `/interview-prep` | One text each, empty until an instructor writes it |
| `/class-docs/show` | The syllabus on a screen in class |
| `/class-docs/weeks/[week]/edit`, `/class-docs/[page]/edit` | The editor |

## Who sees what

The rules are in `lib/class-docs/access.ts`. Every page and the route ask there.

| | Reads | Drafts and editing | View for class |
| --- | --- | --- | --- |
| Fellow | Their own section, with what they turned in | no | no |
| TA | Every section of their track | no | yes |
| Instructor | Every section of their track, also in a semester of theirs that's coming | yes | yes |
| Staff of the track (`web_dev.fellows`, `data_science.fellows`) | What's published. No homework titles, because homework isn't theirs to open | no | no |
| Fellow without a section, or who was dropped | A line that says why it's empty | no | no |
| Staff without a track | The same line | no | no |
| Mentor, alumni, recruiter, partner, guest | Not found | no | no |

- **Two sections:** a fellow who's in both tracks, or is a TA in the other one, picks between them. Their own opens first. Homework shows for the section that the homework pages show
- **A semester that's over** stays readable for as long as the homework pages show it
- **A page never says that there's a draft** to someone who can't see it. It says that nothing is written yet

## The line

`lib/class-docs/line.ts` makes it from the section's own classes. This week is the same as on the homework pages: the last class that
started. In the view for class it's already the next one from an hour before, like attendance. Over a break the class stays where it was, and the
line shows how many weeks are off. Before the first class and after the semester nobody is "here".

## Writing

- One text for each week and track. A section can have another speaker, and a note
- **Two people at once:** a save sends the version it started from (`expected`). If there's a newer one, the route answers 409 with it and saves nothing. The editor keeps both on the page
- **Limits** and what a week needs before the class sees it are in `lib/class-docs/parts.ts`
- **The audit log** has who saved, published or hid which week. Never the text, and logs and events don't have it either

## The view for class

Everyone in the room reads it. So `loadClassHomework` reads nobody's work, and leaves out what only some fellows get: interview prep, and Part 2
of a small task. The page has no menu and no name of who's signed in: `data-plain-screen` on a page tells `app/layout.tsx` to leave
those out. Never add anything about one fellow to it.
