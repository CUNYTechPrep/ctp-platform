# What Claude Code spent is read from the router, by key id

- **Status:** Proposed
- **Date:** 2026-12-26

## Context

Fellows use Claude Code with a key of the classroom router, and the router keeps each key's
spending and its monthly budget. Fellows and staff want to see how close a key is to running out.

## Decision

- The router stays the only place that counts. The platform reads its list of keys when a page
  needs it, keeps the answer for a minute, and saves none of the sums.
- `code_keys` says which key is whose: the router's **id** for the key and the fellow. The key
  itself never gets here. Staff link them, because key names are typed by hand.
- The address and its token are settings of their own, apart from the ones for Haiku. The token is
  the router's read-only one, which can list the keys and do nothing else.
- A fellow's page gets only the sums of their own key. All `STAFF` see everyone's.
- Without an answer the pages say so. They never show zero instead.

## Consequences

### Positive

- The numbers can't disagree with what the router enforces.
- The platform can't make, change or delete a key, also if its token leaks.

### Negative

- The router has to be deployed with its read-only token before the platform has numbers.
- There's one total for the month and none for each day, so the graph shows an average pace.

## Alternatives considered

- **Match by key name.** No setup, but a typo would show one fellow's spending to another.
- **Save the sums every day.** A real line for each day, for a scheduled job and a second copy of the numbers.
