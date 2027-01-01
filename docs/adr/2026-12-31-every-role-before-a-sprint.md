# Every role has someone before a sprint starts, and nobody has one twice

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

A team could start a sprint without a TPM, and one person could have DevOps all semester. Ryan: "when picking a role for a sprint, it should rule out people who have held that role in a past sprint", "it shouldn't let a sprint start without all roles selected", and "sitting out is another role" that someone has only once.

## Decision

- **Nobody has a role twice while someone else on the team comes first.** Once everyone had it, it's open to all of them again. Picks for a later sprint count too, so the order in which a team picks doesn't matter.
- **It's worked out for the whole sprint at once** (`turnsOf()`): someone can have a role again when the team can't fill every role with fewer repeats. Role by role, a team would get stuck when someone new joins: they never had any of the roles, and can only take one.
- **Sitting out can be picked like a role, and nobody has to.** A team has a place for it for each person more than there are roles (`seatsFor()`), in the same table as the roles. Once every role has someone, whoever is left sits out by themselves. So a sprint never waits for that pick, and a team of six works like a team of five.
- **Whoever is picked for something else gives up what they had.** Someone changes roles with one pick, and the page says which role is empty now.
- **One role each.** With fewer people than roles, nobody has more than it takes.
- **A sprint starts once every role has someone:** when the team says so, by itself at its first class, or with the last pick after that. We keep the time of a start as soon as a role changes later, so a sprint that's on stays on.
- **An hour before its last class the retro opens anyway.** A team that never filled its roles can still look back on its sprint and finish it.
- **What a sprint didn't finish goes back to the Backlog by itself.** Its week is over, and that's what the Backlog goes by. We change nothing on GitHub, so finishing never waits for GitHub, and the old week never looks done because its features moved away.

## Consequences

### Positive

- Everyone gets each role, and a team sees early who's next
- The rule is one function without the database, and the page and the server can both ask it

### Negative

- With all but one role filled, the last one can be left to someone who had it. Then two people have to change roles
- A team that wants the same person in a role again has to wait until everyone had it. Staff have no way around it
- Sitting out is a pick and also what's left over, so whoever reads the table has to ask `rolesIn()` who sits out

## Alternatives considered

- **Only what's left over sits out,** and nobody picks it: there's nothing to keep, and nobody can say that they'd like to. We had this first
- **Sitting out has to be picked,** like a role: one more thing that holds a start back, and it only ever has one answer by then
- **Role by role:** simpler to say, and it gets stuck when someone joins or leaves
- **Taking off the milestone of what's left:** a change on GitHub for each feature, by the app, at the moment when a team wants to finish
