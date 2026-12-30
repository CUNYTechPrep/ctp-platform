# The syllabus is one plain Markdown file

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

The platform has two sets of docs, for using it (`/docs`) and for building it (`/dev-help`). A class needs a third: the
syllabus, a homework guide, the fellow ladder and interview prep.

- Instructors change the syllabus all semester, and shouldn't have to do it in two places.
- People should be able to read it as it is, without the platform.
- In class it needs more than text: which week it is, the homework, a view for the projector.
- This repo is public, and real topics and speakers aren't.

## Decision

A track's syllabus is **one flat Markdown file**, not MDX: a heading for each week, a few lines like `Speaker:` and `Link:`
under it, and then ordinary text. The platform makes `/class-docs` from that same file.

- **The file never repeats what the platform knows.** Class dates, homework, due dates and sprints are read when the page opens.
- `lib/class-docs/syllabus-file.ts` reads it. A line it can't read never takes the page down: instructors see its number and what's wrong.
- `lib/class-docs/files.ts` is the only place that knows where a file comes from. The one in this repo is made up, and shows on your own computer, on previews, and on staging while you're one of its made-up people.
- The view for class (`/class-docs/show`) loads nothing about any fellow, so it can't show it by mistake.
- Who reads what is decided in one place, `lib/class-docs/access.ts`.

## Consequences

### Positive

- One thing to edit, in any editor. Git keeps its history.
- No tables, no editor and no route for saving.
- When a class moves, the syllabus moves with it.

### Negative

- A change shows up when the file is published, not at the moment someone types it.
- A mistake in a line is only found when the file is read, not while writing it.
- Search on `/docs` doesn't find words in the class docs.

### Follow-ups

- Decide which private place has the real file, and load it in `files.ts`. Until then production says that nothing is written yet.
- Decide what an old semester shows once the file is about the next one. Now a track has one file for all of its semesters.

## Alternatives considered

- **MDX.** It could hold components, but it's code: one wrong bracket breaks the page, and it isn't nice to read as it is.
- **Text in the database with an editor in the app.** A second place to write, with its own history, drafts and conflicts to build.
- **A file for each week.** Harder to read in one go, and to move a week.
