# One Backlog for a team

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

[Brainstorm's board](2026-12-30-brainstorm-is-a-team-board.md) plans one sprint. Teams have ideas that don't fit in it, or that have to wait for another feature, and those had nowhere to go.

## Decision

- **The board still plans one sprint, and has a Backlog next to it.** A card there has no week and no person, and counts for no points.
- **On GitHub, the Backlog is the team's open issues without a week.** There's no label for it.
- **There's one for a team, and every sprint's board shows it.**
- **A new card in it is kept with one sprint's board.** The board that changes next takes it over, inside the team's lock. Each sprint numbers its cards from another start, so a card stays the same one.

## Consequences

### Positive

- An idea for later isn't lost when the sprint ends, and the next planning starts with it
- An issue that someone makes on GitHub with a `type:` label and without a week's milestone shows up by itself

### Negative

- A new card that's tied to a new card with a week shows only on that sprint's board, until GitHub has the other one
- A team that never plans again loses the new cards that weren't on GitHub, with their last board

## Alternatives considered

- **A board across several sprints.** Weeks that far ahead change, and nobody can say yet who does what in them
- **A table for the Backlog.** A card would move between two tables with each change of its place, and what waits for what would have to work across both
- **A label on GitHub.** It could disagree with the milestone
