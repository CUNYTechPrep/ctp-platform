# Fellows rank their choices, and staff draft teams from that

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

A vote had two picks, and a pitch counted as its writer's first choice. With two picks from everyone, a section often had no teams that worked,
and the instructor put them together by hand. Someone who needs a project for class credit has to get one, whatever the others want.

## Decision

Everyone ranks at least four choices, and the platform works out teams from the rankings. Staff change the draft and save it.

- **A ranking is rows in order** (`project_ranks`), each pointing at a pitch, at a line of the list or at interview prep, like a vote's picks did
- **A pitch isn't anyone's choice by itself.** Its writer ranks too, and can rank it
- **A pitch for class credit is its writer's project.** They rank nothing, and they're on it in every draft. Others can rank it like any pitch, and don't see why it always runs
- **The draft is plain code in the browser** (`lib/pitches/draft.ts`): the cheapest places, where each step down a list costs more than the one before, and a choice has enough people or doesn't run
- **The same rankings give the same draft.** Ties go by a hash, and not by name or time
- **Nothing of a draft is stored.** One request saves all of it or nothing, and the server checks every person and choice again
- **The answer about class credit is read by whoever reads rankings,** so not by TAs, who read the pitch

## Consequences

### Positive

- A whole section is placed in one step, and staff see who got which choice before anyone else sees anything
- It can be tested against every possible draft of a small section

### Negative

- A draft is gone when the page closes, with what staff moved in it
- The old columns for two picks stay in the database, empty for whoever saves again, until a later migration drops them

### Follow-ups

- Drop `first…` and `second…` from `project_votes` once this is out everywhere

## Alternatives considered

- **An AI model that makes the teams.** It can't promise a rule, gives another answer each time, and would read what people wrote about themselves.
- **Handing out places one person after the other.** Whoever is first gets what they want, and the last ones get what's left.
- **Keeping drafts on the server.** Then someone has to decide who sees them and when they go, for something that takes a press to make again.
