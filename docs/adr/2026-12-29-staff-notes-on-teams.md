# Staff take notes on teams, apart from everything fellows see

- **Status:** Proposed
- **Date:** 2026-12-29

## Context

TAs and instructors want to write down each week how a team is doing. In the fall that was a form outside the platform, with a status, an explanation and six more boxes. Mostly only the first two were filled in, and nobody used it to the end.

A note often names a fellow, and says things that the team shouldn't read.

## Decision

- **A number from 1 to 5 and why.** Both are needed, and nothing else is. The platform shows the rest next to it.
- **One table, one reader.** `team_notes` is only read in `lib/team-notes/service.ts`. No page, export, email, analytics view or AI prompt of anyone else uses it.
- **It goes by the track,** for its TAs, instructors and staff, while the semester is on. Being or having been on the team takes that away.
- **One note for each writer.** Nobody changes a colleague's words, and different numbers stay next to each other.
- **They also show where someone decides about a fellow's level,** since the fellow last moved up. The number doesn't count, and there's no filter by it.
- **They're deleted 90 days after the cohort's last day.** The platform has no job that runs by itself, so the next saved note does it.
- **What isn't saved stays in the browser,** and signing out clears it.

## Consequences

### Positive

- It's quick enough to do between teams, also on a phone
- It works on every track, and for teams that plan somewhere else

### Negative

- Old notes stay longer when nobody saves a new one
- A changed note replaces the one before. The audit log says that it changed, and not what it said
- Something typed on a phone isn't on a laptop until it's saved

### Neutral

- What the words for each number are can change in one place, and old notes then read with the new words

## Alternatives considered

- **Drafts on the server.** They'd be on every device. But half a sentence about a fellow would be in the database, and colleagues could see a number that nobody meant yet.
- **One shared note for each team.** Two people would write over each other, and a difference between them would be lost.
