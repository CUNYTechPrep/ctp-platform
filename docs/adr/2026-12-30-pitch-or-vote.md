# A fellow pitches or votes, never both

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

A fellow could [pitch a project and vote too](2026-12-29-votes-point-at-pitches-or-list.md): their pitch was their first choice, and the vote was a backup. The page had two forms under each other, and what a vote
asked for changed with a pitch. It wasn't clear what was needed and what was extra.

## Decision

Each fellow does one of the two.

- **The page starts with the choice,** and only that form shows
- **They can change their mind until pitches close.** A new pitch deletes their vote. To vote instead, they withdraw their pitch first
- **It asks before anything is lost.** What they typed and didn't turn in stays in the other form
- **The server keeps to it,** with two tabs too: a pitch names the vote it takes the place of, and a vote is refused next to a pitch
- **With both from before, the pitch counts.** No migration deletes anything. The vote goes with that fellow's next save

## Consequences

- Staff have one thing for each person, and a pitch without a second choice isn't missing anything
- Nobody knows what someone would do if their pitch isn't picked. Staff place them
- A pitch doesn't ask about class credit, so staff ask whoever pitched

## Alternatives considered

- **Two phases, first everyone pitches and then everyone votes:** that takes longer, and whoever pitched would still do both
- **A check in the database:** pitches and votes are two tables, so it takes a trigger. Saves of one fellow already wait for each other
- **Adding the class credit question to the pitch:** it's for staff only, and a pitch is for the whole section to read
