# Keep every answer to a claim

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

A part of a weekly entry had one row of feedback ([Fellows see feedback on each part of a weekly entry](2026-12-28-evidence-feedback.md)). New words replaced the old ones, and a new note replaced the
old note. So whoever read a part again couldn't see what changed, and the fellow couldn't look back at how it got accepted. There was no way to say that a part doesn't count yet either, only a note.

## Decision

- An answer is **accepted**, **not yet** or only a **note**. "Not yet" needs a note, and it stands until someone accepts that part.
- `evidence_feedback` has **a row for each answer**, with a copy of that part of the entry as it was read (`claim`). The newest row counts. Nothing else moves: `accepted`, `level` and the hash of the words are what they were.
- The same answer to the same words changes its row. Taking an answer back deletes the last row.
- **What nobody answered isn't kept.** An entry saves while someone types, so there would be a version for each save. It also lets a fellow fix something they didn't mean to share, until someone answers.
- **A part whose newest answer is "not yet" stays open**, also after its week is due, until someone accepts it. Only that part, not the entry. It's never late, because when the entry was turned in stays the same. It ends with the
  semester.
- The earlier words and answers are for **the people who read the feedback** and nobody else.
- **The fellow can see which level a part was accepted at**, also in the earlier answers. Until now that was hidden from them.

| | The fellow | TAs of their section, instructors | CTP staff of the track | TAs of other sections | Other fellows |
| --- | --- | --- | --- | --- | --- |
| The entry as it is now | Yes | Yes, a draft too | Once it's turned in | Yes, a draft too | No |
| Earlier words, once someone answered them | Yes | Yes | Yes | No | No |
| Answers and notes | Yes, without who wrote them | Yes | Yes | No | No |
| The level a part was accepted at | Yes | Yes | Yes | No | No |

## Consequences

### Positive

- An accepted part shows only the answer that accepted it. The note from before is in the history
- Whoever reads a part again can see what changed since their note

### Negative

- Something private that someone answered stays in the history. Only removing the account deletes it
- Answers from before this have no copy of the words. The page has them only while that part didn't change
- Between the migration and the new code going live, saving feedback fails, because the old code goes by one row for each part

## Alternatives considered

- **Opening the whole entry again:** rejected. Parts that nobody asked about would change after their week, and an accepted one could lose its check mark by accident.
- **A new due date for each "not yet":** rejected. It takes as long as it takes, and the semester's end is the limit.
- **A table of versions beside the answers:** rejected. A version matters once someone answered it, and then it's on that answer.
- **Keeping every version, also the ones nobody read:** rejected, for the typing and for privacy.
- **Only the hash and the notes:** rejected, because then nobody can see what changed.
