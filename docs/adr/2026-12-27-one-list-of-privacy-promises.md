# One list of privacy promises, changed before the code

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

We tell fellows what happens to their data in many places: help pages, notes next to a box, and the docs of each feature. For example, a homework chat stays
in the fellow's browser. No guide for developers or coding agents said that one, so someone could have saved the chats for a good reason and
never known that we said we don't.

## Decision

- [`docs/privacy.md`](../privacy.md) is the one list of what we promise about people's data. Each promise is a line, with a link to the doc that has the details.
- A change that would break a promise changes that page and the help pages first, in the same PR. Ryan says yes before it's built.
- A new promise goes on the list in the PR that makes it.
- `AGENTS.md` points to the list, so coding agents read it too.

## Consequences

### Positive

- One page to check before you save, show or send something new.
- A promise changes in the open, and never as a side effect.

### Negative

- Each promise is in two places, the list and where people read it. No check compares them, so reviewers do.
- A useful feature can wait on a talk about a promise. That's the point.

### Follow-ups

- Tests hold some of the promises already, like what goes in an analytics view. Add one when you touch a promise that has none.

## Alternatives considered

- **Only in `AGENTS.md`.** People don't read it the way agents do, and it's long already.
- **Only the help pages.** They're for the people we promise it to. They don't say where the code keeps it.
- **A page with all the details.** It would repeat the other docs and go out of date.
