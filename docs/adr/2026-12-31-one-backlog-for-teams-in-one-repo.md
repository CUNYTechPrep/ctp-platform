# One backlog for teams in one repo

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

Some teams build one app in one repo. Each team only saw its own issues here. A team that was done early had to look through GitHub for work, and nobody could tell which issues were free.

## Decision

- **The Backlog has All teams,** with every open issue of the repo and the team that has it. Only the teams that have the repo now see it, and only while it's public.
- **A team can take an issue that no team has.** They see what changes on GitHub first, like everywhere else. The label and the person are added, and nothing is replaced.
- **A team can also take one from another team of the same app** that nobody started, without their yes. That team sees which team took it. When they planned something with it, the page says to ask them first.
- **What's free is decided in one place** (`whyNotFree`), and asked again by what GitHub says right before the change.
- **It says who has an issue,** by their GitHub username, so another team knows whom to ask. Only people on one of the teams now have a name there. The repo is public, so GitHub shows the same.

## Consequences

### Positive

- A team that's out of work finds some in class, without asking around
- Two teams can't take the same issue
- Work moves to the team that has time for it

### Negative

- An issue without a label waits until someone we know opened it or gave it a week
- Giving one back is by hand on GitHub
- A team can lose an issue that it had in mind and never planned here. A flag of its own turns that part off

## Alternatives considered

- **Asking the other team first, on the platform.** Someone has to answer, and a team that's out of work waits meanwhile
- **Assigning only, without a label.** The issue would be in nobody's Backlog
- **Letting staff give them out.** It's slower, and in class the teams can do it themselves
