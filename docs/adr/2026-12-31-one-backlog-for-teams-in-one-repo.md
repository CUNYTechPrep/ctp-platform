# One backlog for teams in one repo

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

Some teams build one app in one repo. Each team only saw its own issues here. A team that was done early had to look through GitHub for work, and nobody could tell which issues were free.

## Decision

- **The Backlog has All teams,** with every open issue of the repo and the team that has it. Only the teams that have the repo now see it, and only while it's public.
- **A team can take an issue that no team has.** They see what changes on GitHub first, like everywhere else. The label and the person are added, and nothing is replaced.
- **What's free is decided in one place** (`whyNotFree`), and asked again by what GitHub says right before the change.
- **It doesn't say who has an issue.** Other teams never saw that here, so it says the team.

## Consequences

### Positive

- A team that's out of work finds some in class, without asking around
- Two teams can't take the same issue

### Negative

- An issue without a label waits until someone we know opened it or gave it a week
- Giving one back is by hand on GitHub

## Alternatives considered

- **Assigning only, without a label.** The issue would be in nobody's Backlog
- **Letting staff give them out.** It's slower, and in class the teams can do it themselves
