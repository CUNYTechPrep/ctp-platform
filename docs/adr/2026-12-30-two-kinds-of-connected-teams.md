# Two kinds of connected teams

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

There was one way to connect teams ([Connected teams review each other](2026-12-29-linked-teams-review-each-other.md)), and a team could be connected in one place. Teams that only review each other's work got a timeline of features they don't build, and a team of a bigger app couldn't also help a team outside it.

## Decision

- **Staff pick one of two kinds.** Teams of the **same app** see each other's open pull requests, a timeline, and what waits for what, and their issue titles are in each other's Brainstorm. Teams that **help each other** see the open pull requests, and nothing of what's planned.
- **A team is in one app at most.** It can help any number of others, also next to its app. We advise two or three, and don't check it.
- **The rules for private repos and EPL partners are the same for both.**
- **Everything that reads which teams are connected says which kind it's for,** with a test for each.
- **What was connected before** builds one app, unless its line says that the teams review each other.

## Consequences

### Positive

- A team sees what it can use, and less of the teams that it only helps
- Three or more teams of one app are a group with a name, for fellows and for whoever looks after them

### Negative

- Staff have one more thing to pick
- `teams.sharedId` stays in the database, unused, until a later migration drops it

## Alternatives considered

- **Letting a team be in several apps.** Then one team has two timelines and two sets of dates to plan by. No team builds two apps.
- **Going by the repo.** Teams of one app can have several repos, and teams in one repo can have projects of their own.
