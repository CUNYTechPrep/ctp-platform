# The team plan shows one sprint, in three stages

- **Status:** Proposed. [Every role before a sprint](2026-12-31-every-role-before-a-sprint.md) changes when it starts by itself
- **Date:** 2026-12-29

## Context

The plan page had three tabs, and who has which role was on a page of its own. A team looked in four places for one sprint, and saw the same features twice.

## Decision

- The page shows **one sprint, and only the stage it's in**: a form before it starts, the work while it's on, and a locked page once it's finished. Every sprint of the semester can be opened from it.
- **A sprint starts when the team says so, or by itself at its first class.** We keep when it was started, and not by whom.
- **Finishing is the last step.** The retro comes first, and then the plan, the roles, the retro and the standup notes are locked.
- A chart shows how many features are left, next to a line for a team that is on pace to finish. It's worked out from when features came in and were done, and nothing about it is stored.
- To show a pull request at its feature, we keep the numbers of the issues it says it closes. Before, we kept only that it closes one.

This changes the page from [teams close their sprints](2026-12-29-teams-close-their-sprints.md). Who may write, who reads it, and that finishing decides nothing about badges stay as they were.

## Consequences

### Positive

- A new TPM sees one thing to do at a time
- Each feature is on the page once, with everything that's known about it

### Negative

- The roles of the whole semester aren't on one page anymore
- A role can't be filled in once the sprint is finished. Before, it could, without a badge
- The chart goes by when an issue was opened. One that moved into the sprint later looks like it was there from the start
- A pull request that GitHub told us about before this shows at its feature after its next change

## Alternatives considered

- **Tabs for each part:** that's what was too much
- **Starting only by hand:** a team that forgets would still see a form in the middle of its sprint
