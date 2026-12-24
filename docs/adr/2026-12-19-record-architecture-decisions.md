# Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

The platform has stack and architecture choices that shape every feature: the
framework, the runtime, the database, sign-in, and the design system. Their
reasons were discussed while the core was built, but the reasons were not
written down where a new fellow, staff member or reviewer would find them. The
repo's `CLAUDE.md` already points to `docs/adr/` for "why each choice was made".

## Decision

We keep architecture decision records in `docs/adr/`, one decision per file,
named as described in [`README.md`](README.md), using
[`template.md`](template.md). Any change to the stack or architecture adds a
record. The definition of done in `CLAUDE.md` lists this as a requirement.

## Consequences

### Positive

- A reviewer or new fellow can see why a choice was made without asking the
  people who made it.
- Changing a decision leaves a trail: the old record is marked superseded and
  the new one says why.

### Negative

- Each record is one more document to keep accurate. A stale record is worse
  than none, so records describe what the repo does, and superseded ones are
  marked as such rather than edited.

### Follow-ups

- The records written alongside this one, dated 2026-12-19, cover the decisions made so far.
- Add the record in the same commit or pull request as the decision it records.

## Alternatives considered

- **Keep the reasons in `PLAN.md` or chat history.** Plans change and chat is
  not kept with the repo, so the reasons get lost.
- **A single `ARCHITECTURE.md`.** One file for every decision grows hard to
  review and hard to supersede piece by piece.
