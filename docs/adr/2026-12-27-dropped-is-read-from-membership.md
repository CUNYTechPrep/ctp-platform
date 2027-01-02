# A drop is a date on the membership, and what it takes away is worked out from that

- **Status:** Proposed
- **Date:** 2026-12-27
- **Changed since:** a drop needs a reason, in a note in the audit log, by [Some changes need a note that says why](2026-12-27-some-changes-need-a-note.md)

## Context

Fellows leave during a cohort. They can still sign in, but their router keys have to stop and their public profile has to go.
The only way to do that was removing the account, which can't be undone and takes their own work away from them.

## Decision

- `cohort_memberships` gets `droppedAt` and `droppedById`. No reason is saved.
- Nothing else is changed or copied. Profiles, the directory, homework and new keys look at the drop each time, with the queries in
  `lib/cohorts/dropped.ts`. Someone who is also an alum, a mentor, staff or a TA keeps what that gives them.
- Router keys are the one thing outside our database. They're paused first, each one confirmed by the router, and `router_keys.pausedByDrop` says
  which ones to resume when the drop is undone.
- Whoever has `cohorts.manage` can drop a fellow, also when they can't manage router keys. A TA, an instructor or staff takes an Admin.

## Consequences

### Positive

- Undoing it brings back exactly what was there, also what they had picked for their profile.
- A page that starts with `fellowPlace()` is closed to them without knowing about drops.

### Negative

- Every new list of fellows has to leave them out. `docs/cohorts.md` says how.
- When the router doesn't answer, staff have to try again before someone is dropped.
- Opening a profile takes one more query.

## Alternatives considered

- **An account status, like suspended.** They could be a fellow again in a later cohort, or a TA now, and a status is for the whole account.
- **Set the profile to private.** Then nobody would know what they had picked, and they could turn it back on.
- **Take away the Fellow role.** Then they can't sign in with only that role, or read their old work.
