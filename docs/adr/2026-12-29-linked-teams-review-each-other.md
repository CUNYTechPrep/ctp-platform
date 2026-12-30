# Connected teams review each other

- **Status:** Proposed. [Two kinds of connected teams](2026-12-30-two-kinds-of-connected-teams.md) changed that there's one way to connect them
- **Date:** 2026-12-29

## Context

Staff can connect teams that build one project ([Teams can share a project](2026-12-29-teams-share-a-project.md)). A team with a project of its own has nobody outside it who looks at its work, and small teams have few people to ask for a review.

## Decision

- **There's one way to connect teams.** Teams with projects of their own are connected like the ones with one project. We don't save which of the two it is.
- **Connected teams see each other's open pull requests:** the title, a link, whether it's a draft and whether it has a review. They also see what the other team builds and a link to its repo. Never who opened or reviewed one.
- **A private repo stays with its team,** with its link and its titles, unless the teams share it. That's the rule of [the timeline](2026-12-29-a-timeline-across-teams.md). Without the GitHub app we don't know that a repo is private, and its link shows.
- **A review for a connected team is evidence like any other.** It's in the reviewer's own list next to their weekly entry, also from a private repo, because only they see that list. It isn't in role badges, team badges or the board, unless the teams share one repo: then it counts like a review for their own team.
- **Only what's connected now counts.** We keep no history of it.

## Consequences

### Positive

- Staff have one thing to learn, and one place decides what teams see
- Nothing new is kept about anyone

### Negative

- Once teams aren't connected anymore, the reviews leave the reviewer's list, also for earlier weeks, unless the teams share one repo. A link that's in an entry stays
- Teams without the GitHub app, and all with an EPL partner, only get the link to the repo
- Nobody is told that a pull request waits, so the team has to look

## Alternatives considered

- **A separate kind of pair for reviews,** with turns or a number for each sprint. It's a second thing to set up, and it makes a review something to tick off.
- **Pairing single fellows.** Teams change, and a team can share out its reviews on its own.
