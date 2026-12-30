# Teams can share a project

- **Status:** Proposed. [Two kinds of connected teams](2026-12-30-two-kinds-of-connected-teams.md) changed that a team is connected in one place at most
- **Date:** 2026-12-29

## Context

Some projects are built by more than one team, in one repo or in several. The platform knew a team's repo, and nothing about which teams belong together. Planning across teams needs that, and a shared repo doesn't say it.

## Decision

- **Staff connect teams by hand** in a shared project: a name, one line, and its teams. A team is in one at most, and all of them are in one semester.
- **It gives the teams only what we list:** the other teams' names, and [a timeline of their features](2026-12-29-a-timeline-across-teams.md). Anything more is added on purpose, and the window that connects teams says all of it before staff save.
- **It takes staff of each team's track.** Instructors can't connect teams.
- **Teams with an EPL partner only share with teams of the same partner.** We check it when it's saved, and again each time something is shared.
- **Stopping takes effect at once** and deletes nothing.

We didn't go by the repo. Teams in one repo can have projects of their own, and teams with one project can have several repos.

## Consequences

### Positive

- One place decides which teams see something of each other

### Negative

- Staff have to connect the teams each semester
- Changing the partners of teams that share a project takes disconnecting them first
