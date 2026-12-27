# Admins can put keys on a backend of someone on staff

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Only the owner could put keys on a model backend of someone on staff ([one owner for each](2026-12-27-one-owner-for-each-model-backend.md)). Admins
now change the backend of many people at once, like all fellows of a track, and that's often for such a backend.

## Decision

- An Admin (`router.accounts`) can put keys on every backend that has an owner, for one person or for many.
- Its limits, and taking keys off it, stay with the owner. So does everything else about it.
- Nothing changes for partners' backends, or for one without an owner.

## Consequences

### Positive

- Admins can set up a whole track without waiting for the owner.

### Negative

- An owner can get keys on their backend that they didn't ask for. Their limit still holds, the router refuses keys that don't fit in it, they can take them
  off, and the audit log says who added them.
- An Admin who added a key by mistake has to ask the owner to take it off, or give the backend another owner.

## Alternatives considered

- **Admins change everything about it.** Then the owner's limit isn't theirs anymore.
- **The owner confirms the keys first.** It's one more step for each change, and the limit already keeps the cost in hand.
