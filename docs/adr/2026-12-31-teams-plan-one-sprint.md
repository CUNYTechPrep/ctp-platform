# Teams plan one sprint at a time

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

A team could write a plan for every sprint of the semester, and give a feature any week of it. That's a lot to think about at once, next to the sprint that's on. What comes later can wait in one list, so a team doesn't need plans for future sprints.

## Decision

- **A sprint opens to plan an hour before the class where it starts,** and closes with its own last class. That first class is the last one before its weeks, so Sprint 1 opens with Week 2's class, and each next one with the last class of the sprint before it. `sprintsNow()` in [`roles.ts`](../../lib/team-badges/roles.ts) decides it for the plan, Brainstorm and Publish.
- **Everything else waits in the [Backlog](2026-12-30-one-backlog-for-a-team.md).** A feature there needs no week, and nothing asks for one: not the plan, the question for standup, or the brief in Slack.
- **Someone can still give an issue a later week on GitHub.** We show it in the Backlog, without a warning, and leave its milestone alone.
- **Nothing that a team wrote is gone.** The page of a later sprint still opens, with the plan to read. New cards on its board are in the Backlog.
- **Roles are the exception.** A team can still pick them for every sprint, so everyone gets a turn.

## Consequences

### Positive

- Fellows have one sprint to think about
- The Backlog is a list to pick from when a sprint starts, and it can be long

### Negative

- During the last class of a sprint, two are open: the one that ends, and the one that starts
- A team that knows a date far ahead has no place for it but the words of the issue

## Alternatives considered

- **Hide what was planned further ahead.** The team did that work, and it's a good start for its Backlog
- **Refuse a later week on GitHub.** The app only reads there, except for Publish
