# Staff give role badges, and the platform says who met them

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

Role badges came by themselves once a sprint was over and everything held ([record](2026-12-28-role-badges-from-github.md)). Whoever decides about a
fellow's level looks at the same sprint on the same page, and wants to decide about the role badge there too.

## Decision

- **The platform counts and gives nothing.** The rules stay in `lib/team-badges/role-checks.ts`, for the fellow's page, the staff's page and the list alike.
- **Whoever may move a fellow's level gives the badge:** the staff of the track and its instructors, on the fellow's page under Badges.
- **Badges has a list** of who met it in a sprint that's over and doesn't have the badge. Someone leaves it when the badge is given, or when someone says that
  this sprint doesn't give it.
- **One that wasn't met can still be given,** with a few words about why in the audit log. The platform can't see everything, and some teams have no app on their repo.
- **The fellow sees what they met,** and that people decide. They don't see when someone said "Not this time".
- **A team's own badges still come by themselves:** homework and milestones.

## Consequences

- Someone has to look after each sprint. Until then nobody gets a role badge.
- Badges that were given before this stay.
- `team_roles` has `declinedAt`. `earnedAt` means that someone gave the badge.

## Alternatives considered

- **Giving it automatically, and taking wrong ones back:** taking a badge away is worse for a fellow than waiting for one.
- **Telling the fellow about "Not this time":** left out for now. An instructor can say it in the note after each sprint.
