# Solutions are imported, for TAs and instructors only

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Solutions stayed in the private repo, where only a few people look. A TA who helps a fellow had to work the problem out first.

## Decision

The import also sends the solutions. TAs and instructors of the track see them next to the problem and next to a fellow's answer.

- **A table of their own with one reader**, `lib/homework/solutions.ts`. A page that loads a version can't get one by accident.
- **Nobody who's a fellow in that semester sees one**, whatever other role they have.
- **They never go to the router.** An assistant that has the solution can be talked into giving it away.
- **They aren't part of a version.** Fellows see no difference, so a better solution needs no new version and no publishing.
- **The command runs them against the tests.** The platform runs no code from an import.

This changes one point of [the first record](2026-12-22-homework-imported-from-a-private-repo.md). The rest of it stays.

## Consequences

### Positive

- A TA can check an answer without solving the problem first.
- An exercise without code can have notes on what a good answer has.

### Negative

- The production database now has the solutions too, so a mistake in who can read them matters more. Tests go over every way in for a fellow.
- A solution that wasn't checked with the command can be wrong.

## Alternatives considered

- **A link to the private repo.** TAs would need access to it, and it has the coming weeks too.
- **Show it to fellows after the due date.** Next year's fellows would have it.
