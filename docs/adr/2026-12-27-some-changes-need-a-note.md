# Some changes need a note that says why

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

The audit log says who did what and when, and not why. Weeks later, nobody remembers why a fellow was dropped or a limit went up.
Asking for a reason each time would teach people to type a dot.

## Decision

- `audit_logs` gets `note`: plain text, up to 300 characters, saved with the entry.
- It's needed where something is hard to undo, costs money or gives someone power: a drop, removing an account, a level, turning off a
  key for good, a limit, and staff roles and permissions. The route refuses the change without one.
- It can be left out for smaller changes. Everything else doesn't ask.
- Whoever may read the entry reads the note. It goes to no log, no event and no other service.
- The windows that take something away without asking, like taking a flag off, ask once now.

## Consequences

### Positive

- The reason is next to the change, in the place where people look for it.

### Negative

- It's free text about people, and nobody can change it later. The box says to leave out private details, and nothing checks that.
- It stays when the account it's about is removed.
- The router says what a limit is now, and not in the same moment as the change. So a lower limit needs a note too.

### Follow-ups

- Decide how long entries and their notes are kept.

## Alternatives considered

- **A list of reasons to pick from.** Quick, but "Other" would be most of them.
- **In `metadata`.** No migration, but the page and the partner's list show fields from there, so one mistake would show it to the wrong people.
- **A note for everything.** People stop writing something useful.
