# Three sets of docs, and the class docs live in the database

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

The platform has two sets of docs. Both are files in this repo:

- **Platform** (`/docs`): how to use it, for everyone signed in.
- **Development** (`/dev-help`): how to build it, only on your own computer
  ([record](2026-12-27-development-help-only-on-your-own-computer.md)).

The class needs a third: the syllabus, a homework guide, the fellow ladder and interview prep. That text is different:

- Instructors write it, often in the week itself, and most of the time not in a code editor.
- It's for the people in the track, and this repo is public.
- It goes with things the database already has: when each section meets, and what homework is out.

## Decision

There are three sets, with a switch between them on each of their pages. **Class docs**, at `/class-docs`, has its text in the
database, and instructors edit it in the app.

- One text per week (`class_texts`) for each track in each semester. A section can have another speaker and a note (`class_text_sections`).
- **The text never repeats what the platform knows.** Dates, in person or remote, homework, due dates and sprint numbers are read
  when the page opens. So they can't be out of step.
- The text is Markdown, shown by the same `ProblemText` as homework. No HTML.
- A save says which version it started from. When it isn't the newest anymore, nothing is saved and the editor shows both.
- The view for class (`/class-docs/show`) loads nothing about any fellow, so it can't show it by mistake.
- Who reads and writes what is decided in one place, `lib/class-docs/access.ts`.

## Consequences

### Positive

- An instructor changes a week without a pull request, and the class sees it at once.
- When a class moves, the syllabus moves with it.
- No real syllabus text is in the public repo.

### Negative

- There's no history of a text. The audit log says who saved which week and when, and not what it said.
- Search on `/docs` doesn't find words in the class docs.
- A new semester starts empty.

### Follow-ups

- Copy the texts of an earlier semester into a new one.
- When the levels' rubric is in the app, link the ladder page to it. The ladder page doesn't hold a copy.

## Alternatives considered

- **MDX files in this repo, like the other two sets.** The repo is public, and every change would need a pull request and a deploy.
- **Files in the private homework repo.** They would be private, but still not something to change ten minutes before class.
- **A document somewhere else, with a link to it.** It wouldn't know the dates, the homework or who's in which section.
