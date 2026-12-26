# Staff pause router keys and turn them off on the platform, and no key is deleted

- **Status:** Proposed
- **Date:** 2026-12-26

## Context

Staff need to stop a key: for a while, or for good when somebody leaves or a key leaks. Until now that
took the router's admin token, and the router could only delete a key, together with what it used. The
numbers of a stopped key still matter for what the program spends.

## Decision

- A key in the router has a state: active, `paused` or `off`. The router refuses a key that isn't active,
  and says why. The record stays, so the key is still in the list and in the usage reports.
- The router gets one more token, `ADMIN_PAUSE_TOKEN`, that can only change the state. The platform has it
  as `CLASSROOM_ROUTER_PAUSE_TOKEN`. The create token still only creates.
- `off` is for good for that token. Only the admin token can undo it.
- It works on every key, also the ones that apps use and that aren't linked to anyone. The dialog says
  who would notice, and asks first.
- Only `STAFF` can do it. The server checks it, and `audit_logs` has every change.

## Consequences

### Positive

- Nobody needs the admin token to stop a key, and the numbers stay complete.

### Negative

- With a leaked pause token, somebody could stop every key, apps included. The admin token can turn
  them on again.
- A change can take a minute to reach every place the router runs in.
- One more secret to set.

## Alternatives considered

- **Let the create token do it too.** One secret less, but a leak of one token would then do both.
- **Delete the key.** The router can already, but the numbers go with it.
- **Block the key only on the platform.** The key goes straight to the router, so that would stop nothing.
