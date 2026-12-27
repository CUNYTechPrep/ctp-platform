# What Claude Code spent is read from the router, by key id

- **Status:** Accepted. For now the keys work in tools like OpenCode, not in Claude Code itself ([ai.md](../ai.md#what-claude-code-spent)). The platform can stop a key since [Staff pause router keys and turn them off on the platform, and no key is deleted](2026-12-26-staff-pause-router-keys.md), and set limits since [Staff set the router's spending limits on the platform](2026-12-26-staff-set-router-limits.md).
- **Date:** 2026-12-26

## Context

Fellows use Claude Code with a key of the classroom router, and the router keeps each key's
spending and its monthly budget. Fellows and staff want to see how close a key is to running out.

## Decision

- The router stays the only place that counts. The platform reads its list of keys when a page
  needs it, keeps the answer for a minute, and saves none of the sums.
- A table says which key is whose (now `router_keys`,
  see [another record](2026-12-26-staff-create-router-keys.md)): the router's **id** for the key and the fellow. The key
  itself is never saved here. Staff link them, because key names are typed by hand.
- The address and its token are settings of their own, apart from the ones for Haiku. The token is
  the router's read-only one, which can list the keys and do nothing else.
- A fellow's page gets only the sums of their own key. All `STAFF` see everyone's.
- Without an answer the pages say so. They never show zero instead.

## Consequences

### Positive

- The numbers can't disagree with what the router enforces.
- The platform can't change or delete a key, also if its tokens leak. Creating one is in
  [another record](2026-12-26-staff-create-router-keys.md).

### Negative

- The router has to be deployed with its read-only token before the platform has numbers.
- There's one total for the month and none for each day, so the graph shows an average pace.

## Alternatives considered

- **Match by key name.** No setup, but a typo would show one fellow's spending to another.
- **Save the sums every day.** A real line for each day, for a scheduled job and a second copy of the numbers.
