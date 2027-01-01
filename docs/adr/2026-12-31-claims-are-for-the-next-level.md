# Claims are always for the next level

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

Whoever accepted a part of a weekly entry picked a level for it, FE1 to FE4 ([Fellows see feedback on each part of a weekly entry](2026-12-28-evidence-feedback.md)). So a fellow at FE1 could have parts accepted as
FE4, and **Change** on their page could give them FE4 at once. TAs picked without knowing where the fellow was, because their level wasn't for them. The program's rule is that nobody skips a level.

## Decision

- **A claim is for the level after the one the fellow has.** At FE4 it's for FE4. Whoever reads it presses one **Accept**, and the server writes the level (`goesFor()` in `lib/badges/badges.ts`, `save()` in `lib/badges/feedback.ts`).
- **The page says which level it showed, and the server checks it.** Did someone move the fellow up in the meantime? Then nothing is saved, and the page asks to load again.
- **What was accepted keeps its level.** After a move the next level starts from nothing. A new note on an accepted part doesn't change its level.
- **An open claim closes when the fellow moves up,** because it was for the level they have now. A new answer opens it again.
- **A level goes up one at a time**, also under **Change** (`changeBadge()`). Down can be more than one, to fix a mistake.
- **A TA sees the level of the fellows in their own section**, where they answer the entry. Without it, "Accept" wouldn't say for what.

| Who sees a fellow's level | Before | Now |
| --- | --- | --- |
| The fellow, their instructors, the staff of their track | Yes | Yes |
| TAs of their own section | Only when it's on their profile | Yes, where they answer a weekly entry |
| TAs of other sections, other fellows | Only when it's on their profile | The same |

## Consequences

### Positive

- One button in place of four, and nobody can accept a part for the wrong level by accident
- The four parts for the next level are the ones that were accepted for exactly that level

### Negative

- A claim that shows more than the next level counts for the next one only. The fellow makes a new one after they move up
- A TA learns a level that the fellow may have kept off their profile
- A part that was accepted for a level further up, from before this, doesn't count for the next one until someone takes it back and accepts it again
- A "not yet" from just before a move is lost to the fellow as something to send again

## Alternatives considered

- **Keeping the four buttons and refusing the wrong ones:** rejected. Three of the four would never work.
- **Counting a higher level for the next one too:** rejected, because from now on there is none, and it would let old picks skip.
- **Not showing the level to TAs, and only saying "for their next level":** rejected. They'd have to guess what to look for, and the levels ask for different things.
- **Leaving open claims open after a move:** rejected. The note asks for what the old level needs.
