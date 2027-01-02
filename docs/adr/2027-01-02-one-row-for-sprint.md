# The sprint above one row of pages

- **Status:** Proposed
- **Date:** 2027-01-02

## Context

Sprint had a row of pages, and Planning had a second one under it with Goal and work, Roles, Start and All teams. Which sprint was under that, and each page had its own. On a phone both rows wrapped, and someone who went from Planning to Standup lost the sprint they picked.

## Decision

- **First the title, then which sprint, then the pages, then the page.** Picking a sprint keeps the page that's open, and another page keeps the sprint.
- **On Every team the teams are under the row,** because the sprint is for each page there, and the team only for that one.
- **The sprint that's on says so,** so it's one press away from every other one.
- **Every page is in the one row:** Overview, Planning, Roles, Start sprint, Standup, Shared issues and Every team. Roles and Start sprint come after Planning, in the order a team goes through them, and each step still leads on to the next.
- **Overview was This sprint.** That's wrong once someone picks another one.
- **Shared issues was All teams.** It has every open issue of a shared repo, and Every team is in the same row. Only a team that shares its repo has it. It isn't about one sprint, so it says that in place of the sprints.
- **A page where the picked sprint has nothing to do says so, and leads on:** to the sprint that the team can plan now, or to the notes of the one that's on.
- **Who sees a page is under the row,** so the row doesn't move from page to page.
- **The addresses stay as they are.** Without a sprint in it, Planning still opens the one that the team can plan now, and the others the one that's on.

## Consequences

### Positive

- Each page is one press away, and there's one place to look for it
- The pages never show two different sprints

### Negative

- Six or seven links take two lines on a phone
- In the last class of a sprint, the way from Overview to the next plan takes one more press

## Alternatives considered

- **Every step of planning on one page.** It got too long with the board and the Backlog
- **A row that scrolls sideways on a phone.** Then half of the pages are out of sight
- **Planning goes to the next sprint by itself from Overview.** Then the sprint above the row changes when someone only wanted another page
