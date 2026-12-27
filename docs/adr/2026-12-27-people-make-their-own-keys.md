# People make their own router keys, with one set of limits

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

Staff made every router key and had to get it to its owner, in a chat or an email. One key for everything is also hard to work with: when a laptop
gets lost, everything stops. But a second key had limits of its own, so it doubled what someone could use.

## Decision

- Fellows, TAs, instructors and staff make their own keys on their dashboard. Everyone on a team makes its keys.
- All keys of one person share one set of limits (staff can choose otherwise: [the record](2026-12-27-staff-keys-with-their-own-limits.md)), and all keys of one team share another. The router does the counting. Staff set the limits once.
- A key is shown once, on the page that makes it. The platform keeps its id and the name its owner gave it, never the key.
- One person or team has at most five working keys.
- Someone can turn off their own keys, and anyone on a team the team's. Pausing, resuming and setting limits stay with staff.
- Someone with a paused key can't make a new one.
- The platform makes a second key only when the router says that it can share limits.

## Consequences

### Positive

- No key goes through a chat or an email.
- A lost key can be turned off at once, by its owner, and nothing else stops.
- More keys don't cost more.

### Negative

- One key that gets out can use up the limits of all of them. The limits for an hour and a month hold that down.
- Someone on a team can turn off the key its site uses. The audit log says who did.
- Keys from before stay apart: each has its own limits until it's turned off.
- The router has to be updated first. Until then everyone can have one key here.

### Follow-ups

- Tell someone when their keys come close to a limit. That's for the notifications team.

## Alternatives considered

- **Limits for each key, and staff approve a second one.** More work for staff, for the same total.
- **Show a key again later.** We would have to keep it, and then whoever gets into the platform has every key.
