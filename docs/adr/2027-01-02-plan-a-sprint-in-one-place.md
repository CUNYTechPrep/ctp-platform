# Plan a sprint in one place

- **Status:** Proposed. [Sprint has its own entry](2027-01-02-sprint-has-its-own-entry.md) changes where it is, and joins the goal, the work and the Backlog
- **Date:** 2027-01-02

## Context

A team planned a sprint in two places. [The plan](2026-12-31-pick-the-work-on-the-plan.md) had its goal, its roles and its start, with a list to pick the work from. [Brainstorm](2026-12-30-brainstorm-is-a-team-board.md) had a board with the same issues.
With both, there were two ways to pick the same work and two buttons that sent it to GitHub.

## Decision

- **Planning is a tab of the team's page,** with four steps: Goal, Work, Roles and Start. Each one is a page of its own.
- **A team has one way to pick work.** That's the board for a team whose staff turned it on, and the list for the others.
- **Both end in the same Publish.** What goes to GitHub is there to read, and one press sends exactly that.
- **Who can open what stays the same,** and so do both switches.
- **An EPL partner's team has no Work step,** because nothing of its repo is here.
- **The old addresses lead to the right step.** In code, the database and the audit log, the board is still called brainstorm.

## Consequences

### Positive

- Nobody has to know which of two pages has the change they're looking for
- Planning says the goal above the work, so the two stay together

### Negative

- Work is one more page to go through before a sprint starts
- A team that gets the board later has to learn a second way to pick work

## Alternatives considered

- **Everything on one page.** With the board it'd be too long for a phone
- **The list next to the board.** They change the same thing, and a team would ask which one counts
