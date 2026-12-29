# A timeline across teams

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

Teams that build one project wait for each other's features. Each team's plan shows its own, and nobody sees that a feature is due before the one it needs.

## Decision

- **The timeline comes from GitHub,** like the plans. A bar goes from the start of the sprint a feature is planned in to the class it's due by. Nobody types dates.
- **What waits for what is GitHub's "Blocked by".** The app hears `issue_dependencies`, and we keep only the two repos and numbers. Labels were the other idea. They can't name one issue in another repo.
- **Fellows see the teams of their own shared project.** TAs, instructors and staff see their track's.
- **It's about features.** It never says who does one, and doesn't rank teams.
- **Another team's private repo stays private.** A fellow reads that something there is in the way.
- **A partner's repo is never kept.** The app isn't for those, and the platform drops their events too.
- **The chart is plain HTML and SVG** without a library. The sentences and tables below it say the same.

## Consequences

### Positive

- A feature that's due before the one it needs is easy to see
- Nothing new to fill in on the platform

### Negative

- Links from before the app was installed are missing until someone sets them again
- Giving a team a partner deletes what the platform kept of its repo, also for a team that shares the repo
