# A staff member's full backend can go on with one of CTP's

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

A model backend that isn't CTP's stops when its monthly limit is reached ([one owner for each](2026-12-27-one-owner-for-each-model-backend.md)). For a backend of someone
on staff, that stops the fellows on it in the middle of a month.

## Decision

- An Admin (`router.accounts`) can let a staff member's backend go on with one of CTP's, with a maximum a month. CTP pays from the backend's own limit on.
- The owner sees it and can't change it.
- It ends when the owner changes, and before the owner leaves staff or their account closes. The router has to confirm it, and it's checked once more after that's saved.
- Partners' backends still stop when they're full.
- The router enforces the permission and the maximum. The platform decides that it's only for staff, because the router doesn't know the difference.

## Consequences

### Positive

- Fellows on a staff member's backend can go on working, and what CTP can pay for it is known.

### Negative

- An owner who lowers their own limit moves cost to CTP, up to the maximum.
- Taking someone off staff needs an answer from the router when they have this on.
- It needs a newer classroom router. Until then the page says that it isn't available.

## Alternatives considered

- **The owner turns it on.** Then someone spends CTP's money without CTP's say.
- **No maximum.** Then nobody knows what it can cost.
