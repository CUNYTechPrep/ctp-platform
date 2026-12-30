# One good week is enough for a role badge

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

A role badge asked for everything to hold for a whole sprint ([record](2026-12-28-role-badges-from-github.md)). One bad day in the first week took the badge away with a week still to go. For DevOps it meant looking at main on every weekday, which is a lot for a student with other classes.

## Decision

- **One good week in the sprint is enough,** for all four roles. So everyone has two chances. A bad week never undoes a good one.
- **DevOps:** main is green when class starts. It's the start of the team's own section's class, and what happens between two classes doesn't count.
- **A class from before the team picked them doesn't count.** When that leaves one, the next sprint's first class counts too. Then the outcome waits for it.
- **TPM:** the team finishes that week's milestone.
- **Security:** code scanning ran on main in the sprint, and the week ends with no open alerts.
- **Platform:** they reviewed each of the team's pull requests that touch shared code and merged that week, and nothing they approved that week was reverted before the sprint ended. In a week where none merged, one review of shared code is enough.
- **Staff still give the badge by hand** ([record](2026-12-29-staff-give-role-badges.md)), and see every week.

## Consequences

- `lib/team-badges/role-checks.ts` counts by week, and has no days anymore.
- For Platform, a good week is only sure once the sprint is over. The page says so.
- More people meet it than before. Badges that were given stay.

## Alternatives considered

- **Every weekday, with one free day:** still something to look at each day.
- **All weeks, with a second try in the next sprint:** the role moves to somebody else then.
