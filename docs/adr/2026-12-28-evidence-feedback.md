# Fellows see feedback on each part of a weekly entry

- **Status:** Proposed. [Keep every answer to a claim](2026-12-31-keep-every-answer-to-a-claim.md) changed that there's one row for each part
- **Date:** 2026-12-28

## Context

Whoever decides about a level reads a fellow's weekly entries. The fellow only heard back when their level moved. They should see which evidence counts, and
kudos should ask for little.

## Decision

- Staff of the track, its instructors and the **TAs of the fellow's own section** accept a part of an entry, or write a note about it. The fellow sees a check mark and the note on their advancement page.
- It's kept in `evidence_feedback`, one row for each part, with a **hash of the words** it was about. When the fellow changes them, it isn't accepted anymore.
- **One kudos each sprint.** The platform counts it from the entries, and nobody approves it. There's no badge for it.
- The page still suggests no level.

## Consequences

- An accepted part can't turn into something nobody read.
- The fellow doesn't see who wrote the note. The audit log has that.
- TAs give it where they read the entry (`/homework/review/[id]`). They have no page like the staff view, and they still don't decide about levels. A TA of another section reads the entry and can't answer it.

## Alternatives

- **One check mark for a whole entry:** rejected, because the parts are often not equally strong.
- **Locking an accepted part:** rejected, because a fellow should be able to fix their entry.
