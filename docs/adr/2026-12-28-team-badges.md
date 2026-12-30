# Team badges, and what teammates see of each other's homework

- **Status:** Accepted. The ranking is replaced by [A sprint recap instead of a ranking](2026-12-30-sprint-recap-instead-of-a-ranking.md)
- **Date:** 2026-12-28

## Context

Teams should finish a week together, and see who might need a hand. Until now nobody but a fellow, their TAs and their instructors knew
whether they were done with their homework. Every badge belonged to one person, and staff gave it.

## Decision

- **Teammates see one thing about each other's homework:** Complete or Not yet, for this week. An excuse is Complete, and late work too.
- **A team earns badges together,** a picture for each kind and the week in words. A week with nothing to do or nothing planned has none.
  For homework it takes at least two people who had some that week.
- **The badges of a track are a set in code,** with their sprints. The table keeps a badge by its id, so another track can have a
  different system without a migration. A track without a set has none of it.
- **Badges are kept in a table,** and written down when someone looks. Counting them again each time would take one away when a team changes.
- **Teams are ranked, never people,** by badges in a sprint. Only the first three places show, and each sprint starts fresh.
- **A promotion is on the page only for a fellow who shows that badge,** and whose profile members can open.

## Consequences

- A team without a badge for a week tells the other teams that someone on it wasn't done. It doesn't say who. On a team of two, the other person can tell.
- `badges.levelAt` is new. A level from before it isn't under Moved up.
- Opening a page can write. It only adds badges, and twice is the same as once.
- Milestone badges come from [the GitHub app](2026-12-28-read-only-github-app.md).

## Alternatives considered

- **Showing what's open, or that something was late or excused:** more than a teammate needs to offer a hand.
- **Giving a badge while someone turns something in:** it puts team code in the way of saving homework, and misses an excuse that's approved later.
- **An enum of badges in the database:** each new one, and each other track's, would be a migration.
