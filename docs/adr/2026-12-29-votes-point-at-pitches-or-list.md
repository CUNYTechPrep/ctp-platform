# A project vote points at a pitch or at a line of the section's list

- **Status:** Accepted. [Fellows rank their choices, and staff draft teams from that](2026-12-30-ranked-choice-and-drafted-teams.md) changes how many picks there are, and what a pitch counts as
- **Date:** 2026-12-29

## Context

In the first week fellows pitch a project, vote for two, or do both, and then an instructor puts teams together. Some of what they can vote for
comes from other fellows, and the rest from the instructor. It's one piece of homework, turned in like the others. Pitches are for the whole
section to read, and votes are only for whoever makes the teams. People withdraw, change sections and get dropped while this goes on.

## Decision

Pitches, lines of the voting list and votes each have a table. A vote has one row for each fellow, and each of its two picks points at a pitch or at a line of the
list. The submission of the homework item says only that something was turned in.

- **What can be picked isn't stored.** It's worked out from the lines that aren't hidden and from where the writers of pitches are now
- **A pick stays when what it points at goes off the list.** The page says so to the fellow and to staff
- **Interview prep, no project, is a pick of its own.** Every section has it from the start and nobody can take it away, so it has no line, and a vote has a field for it
- **A pitch is its writer's first choice without a row that says so.** Their vote holds what comes after it
- **A withdrawn pitch keeps an empty row,** and a new pitch is a new one
- **Who reads votes is who may change the track's teams** (`managesTeams()`), and not who reads homework

## Consequences

### Positive

- Nothing has to be fixed up when someone moves or is dropped, and undoing a drop brings everything back
- Pitches and votes have different readers, and no query for one can bring the other along by accident
- An instructor can fill the list with anything, without a deploy

### Negative

- A pick has three columns, and the database has checks that only one is used
- A TA who reads a section's other homework doesn't read its votes, which is a difference to remember

### Follow-ups

- None

## Alternatives considered

- **Everything in the submission as JSON.** Whoever reads homework would read the votes, and nothing would stop a line with votes from being deleted.
- **One table for all choices, with a row for each pitch.** That row has to change whenever its writer moves, withdraws or is dropped.
- **A line for interview prep in every list.** Each new section has to get one, and the code has to know which line it is to ask other questions and to stop it from being deleted.
- **Suggesting teams from the votes.** The instructor decides, and a suggestion soon looks like a decision.
