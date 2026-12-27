# Staff can have keys with limits of their own

- **Status:** Proposed
- **Date:** 2026-12-27

## Context

All keys that one person makes share one set of limits ([the record](2026-12-27-people-make-their-own-keys.md)). Staff also need keys for separate things,
like one for coding and one for trying out the platform, and one of them shouldn't use up what the other needs.

## Decision

- When someone on staff makes a key for themselves, they pick: it shares the limits of their other keys, or it has its own.
- Its own limits start as the ones for every key. Whoever has `keys.staff`, like Admins, can type others in the same form, and says why.
- The amounts are set before anyone sees the key. When the router refuses them, the key is turned off.
- The most working keys stays five, and a paused key still stops new ones.
- Without `keys.staff` there are at most five sets of limits in a month, also when some of the keys are off. A lower limit that staff set on one of
  their keys goes for a new separate key too. When the router doesn't say what those limits are, there's no new key.
- Everyone else's keys go on sharing their limits.

## Consequences

### Positive

- Each thing has its own budget and its own numbers.
- It works with the router as it is, also before it can share limits.

### Negative

- Someone on staff can use five times the limits in a month. The router counts each one in full, and makes none that wouldn't fit in what a backend has.
- A key like this starts on the usual backend, also when their first key is on another one. Whoever looks after the backends moves it.

## Alternatives considered

- **Limits for each key, for everyone.** Then a fellow could make more keys to get more use.
- **Make the key first, and set the limits on the page for staff.** Two places for one thing, and the key works with other limits in between.
